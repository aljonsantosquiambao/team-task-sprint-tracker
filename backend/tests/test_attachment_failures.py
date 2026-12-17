
from dataclasses import replace
from io import BytesIO
from uuid import uuid4

import pytest
from fastapi import HTTPException
from PIL import Image
from sqlalchemy import select

from app.core.security import hash_password
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import StorageError
from app.services.task_attachment_service import (
    AttachmentLimits,
    delete_attachment,
    download_attachment,
    upload_attachment,
)


def create_image():
    stream = BytesIO()

    with Image.new("RGB", (100, 100), color="blue") as image:
        image.save(stream, format="PNG")

    return stream.getvalue()


@pytest.fixture
def failure_context(db_session, tmp_path):
    storage_path = tmp_path / "attachments"

    storage = LocalStorageService(
        root_path=storage_path,
    )

    user = User(
        id=uuid4(),
        full_name="Storage Failure Test Member",
        email=f"failure-{uuid4().hex}@example.com",
        hashed_password=hash_password("TestPassword123!"),
        role=UserRole.MEMBER,
        is_active=True,
    )

    db_session.add(user)
    db_session.flush()

    task = Task(
        id=uuid4(),
        title="Attachment Failure Test",
        status=TaskStatus.TODO,
        priority=TaskPriority.MEDIUM,
        created_by=user.id,
        assignee_id=user.id,
    )

    db_session.add(task)
    db_session.commit()

    return {
        "db": db_session,
        "user": user,
        "task_id": task.id,
        "storage": storage,
        "storage_path": storage_path,
        "limits": AttachmentLimits(),
    }


def perform_upload(context):
    return upload_attachment(
        db=context["db"],
        task_id=context["task_id"],
        current_user=context["user"],
        storage=context["storage"],
        limits=context["limits"],
        file=BytesIO(create_image()),
        file_name="evidence.png",
        content_type="image/png",
        caption="Storage failure test",
    )


def perform_download(context, attachment_id):
    return download_attachment(
        db=context["db"],
        task_id=context["task_id"],
        attachment_id=attachment_id,
        current_user=context["user"],
        storage=context["storage"],
    )


def perform_delete(context, attachment_id):
    return delete_attachment(
        db=context["db"],
        task_id=context["task_id"],
        attachment_id=attachment_id,
        current_user=context["user"],
        storage=context["storage"],
    )


def get_attachment_records(context):
    return list(
        context["db"].scalars(
            select(TaskAttachment).where(
                TaskAttachment.task_id == context["task_id"]
            )
        ).all()
    )


def get_storage_files(context):
    return {
        path.relative_to(
            context["storage_path"]
        ).as_posix()
        for path in context["storage_path"].rglob("*")
        if path.is_file()
    }


# ============================================================
# Storage write failure
# ============================================================


def test_storage_write_failure_returns_503(
    failure_context,
    monkeypatch,
):
    context = failure_context

    def fail_save(*args, **kwargs):
        raise StorageError(
            "Simulated storage write failure"
        )

    monkeypatch.setattr(
        context["storage"],
        "save",
        fail_save,
    )

    with pytest.raises(HTTPException) as exc_info:
        perform_upload(context)

    assert exc_info.value.status_code == 503

    assert get_attachment_records(context) == []
    assert get_storage_files(context) == set()


# ============================================================
# Database flush failure
# ============================================================


def test_database_flush_failure_cleans_up_file(
    failure_context,
    monkeypatch,
):
    context = failure_context

    def fail_flush(*args, **kwargs):
        raise RuntimeError(
            "Simulated database flush failure"
        )

    with monkeypatch.context() as patch:
        patch.setattr(
            context["db"],
            "flush",
            fail_flush,
        )

        with pytest.raises(
            RuntimeError,
            match="Simulated database flush failure",
        ):
            perform_upload(context)

    assert get_attachment_records(context) == []
    assert get_storage_files(context) == set()


# ============================================================
# Stored file size mismatch
# ============================================================


def test_stored_file_size_mismatch_cleans_up_file(
    failure_context,
    monkeypatch,
):
    context = failure_context

    original_save = context["storage"].save

    def save_with_invalid_size(*args, **kwargs):
        stored_file = original_save(
            *args,
            **kwargs,
        )

        return replace(
            stored_file,
            file_size=stored_file.file_size + 1,
        )

    monkeypatch.setattr(
        context["storage"],
        "save",
        save_with_invalid_size,
    )

    with pytest.raises(HTTPException) as exc_info:
        perform_upload(context)

    assert exc_info.value.status_code == 503

    assert get_attachment_records(context) == []
    assert get_storage_files(context) == set()


# ============================================================
# Storage read failure
# ============================================================


def test_storage_read_failure_returns_503(
    failure_context,
    monkeypatch,
):
    context = failure_context

    attachment = perform_upload(context)
    attachment_id = attachment.id
    storage_key = attachment.storage_key

    def fail_open(*args, **kwargs):
        raise StorageError(
            "Simulated storage read failure"
        )

    monkeypatch.setattr(
        context["storage"],
        "open",
        fail_open,
    )

    with pytest.raises(HTTPException) as exc_info:
        perform_download(
            context,
            attachment_id,
        )

    assert exc_info.value.status_code == 503

    assert len(get_attachment_records(context)) == 1

    assert context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Storage provider mismatch
# ============================================================


@pytest.mark.parametrize(
    "operation",
    ["download", "delete"],
)
def test_storage_provider_mismatch_returns_503(
    failure_context,
    operation,
):
    context = failure_context

    attachment = perform_upload(context)
    attachment_id = attachment.id
    storage_key = attachment.storage_key

    # Simulate metadata associated with another provider.
    attachment.storage_provider = "r2"

    context["db"].commit()

    with pytest.raises(HTTPException) as exc_info:
        if operation == "download":
            perform_download(
                context,
                attachment_id,
            )
        else:
            perform_delete(
                context,
                attachment_id,
            )

    assert exc_info.value.status_code == 503

    assert len(get_attachment_records(context)) == 1

    assert context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Database commit failure
# ============================================================


def test_database_commit_failure_retains_file(
    failure_context,
    monkeypatch,
    caplog,
):
    context = failure_context

    def fail_commit(*args, **kwargs):
        raise RuntimeError(
            "Simulated database commit failure"
        )

    with monkeypatch.context() as patch:
        patch.setattr(
            context["db"],
            "commit",
            fail_commit,
        )

        with pytest.raises(
            RuntimeError,
            match="Simulated database commit failure",
        ):
            perform_upload(context)

    assert get_attachment_records(context) == []

    storage_files = get_storage_files(context)

    # Retain the physical file for reconciliation.
    assert len(storage_files) == 1

    assert "reconciliation required" in caplog.text

    # Clean up the intentionally retained test file.
    for storage_key in storage_files:
        context["storage"].delete(
            storage_key=storage_key,
        )

    assert get_storage_files(context) == set()


# ============================================================
# Physical deletion failure
# ============================================================


def test_physical_deletion_failure_is_logged(
    failure_context,
    monkeypatch,
    caplog,
):
    context = failure_context

    attachment = perform_upload(context)
    attachment_id = attachment.id
    storage_key = attachment.storage_key

    def fail_delete(*args, **kwargs):
        raise StorageError(
            "Simulated physical deletion failure"
        )

    with monkeypatch.context() as patch:
        patch.setattr(
            context["storage"],
            "delete",
            fail_delete,
        )

        perform_delete(
            context,
            attachment_id,
        )

    # Metadata deletion must remain committed.
    assert get_attachment_records(context) == []

    # The physical file remains for future reconciliation.
    assert context["storage"].exists(
        storage_key=storage_key,
    )

    assert "storage cleanup failed" in caplog.text

    # Clean up the intentionally retained test file.
    context["storage"].delete(
        storage_key=storage_key,
    )

    assert get_storage_files(context) == set()


# ============================================================
# Recovery after failed upload
# ============================================================


def test_upload_retry_succeeds_after_storage_failure(
    failure_context,
    monkeypatch,
):
    context = failure_context

    def fail_save(*args, **kwargs):
        raise StorageError(
            "Simulated temporary storage failure"
        )

    with monkeypatch.context() as patch:
        patch.setattr(
            context["storage"],
            "save",
            fail_save,
        )

        with pytest.raises(HTTPException) as exc_info:
            perform_upload(context)

        assert exc_info.value.status_code == 503

    assert get_attachment_records(context) == []
    assert get_storage_files(context) == set()

    # Retry after restoring the original storage service.
    attachment = perform_upload(context)

    assert attachment.id is not None

    assert len(get_attachment_records(context)) == 1

    assert get_storage_files(context) == {
        attachment.storage_key,
    }

    assert context["storage"].exists(
        storage_key=attachment.storage_key,
    )
