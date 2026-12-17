
import os
from datetime import UTC, datetime, timedelta
from io import BytesIO
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.core.security import hash_password
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services import attachment_cleanup_service
from app.services.attachment_cleanup_service import (
    cleanup_orphaned_attachments,
)
from app.services.attachment_reconciliation_service import (
    ReconciliationReport,
)
from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import StorageError

GRACE_SECONDS = 86400
FILE_CONTENT = b"Attachment cleanup test content"


@pytest.fixture
def cleanup_context(db_session, tmp_path):
    storage = LocalStorageService(
        root_path=tmp_path / "attachments",
    )

    user = User(
        id=uuid4(),
        full_name="Cleanup Test Member",
        email=f"cleanup-{uuid4().hex}@example.com",
        hashed_password=hash_password("TestPassword123!"),
        role=UserRole.MEMBER,
        is_active=True,
    )

    db_session.add(user)
    db_session.flush()

    task = Task(
        id=uuid4(),
        title="Attachment Cleanup Test",
        status=TaskStatus.TODO,
        priority=TaskPriority.MEDIUM,
        created_by=user.id,
        assignee_id=user.id,
    )

    db_session.add(task)
    db_session.flush()

    context = {
        "db": db_session,
        "storage": storage,
        "user_id": user.id,
        "task_id": task.id,
        "now": datetime.now(UTC).replace(microsecond=0),
    }

    db_session.commit()

    return context


def create_file(
    context,
    *,
    age_seconds=172800,
    task_id=None,
):
    attachment_id = uuid4()

    selected_task_id = (
        task_id or context["task_id"]
    )

    storage_key = (
        f"tasks/{selected_task_id}/{attachment_id}.png"
    )

    context["storage"].save(
        storage_key=storage_key,
        file=BytesIO(FILE_CONTENT),
        content_type="image/png",
        max_size=1024,
    )

    file_path = (
        context["storage"].root_path / storage_key
    )

    modified_at = (
        context["now"]
        - timedelta(seconds=age_seconds)
    ).timestamp()

    os.utime(
        file_path,
        (modified_at, modified_at),
    )

    return storage_key


def create_attachment_record(
    context,
    storage_key,
    *,
    provider="local",
    commit=True,
):
    attachment_id = storage_key.split("/")[-1].split(".")[0]

    from uuid import UUID

    attachment = TaskAttachment(
        id=UUID(attachment_id),
        task_id=context["task_id"],
        uploaded_by=context["user_id"],
        file_name="evidence.png",
        storage_key=storage_key,
        storage_provider=provider,
        content_type="image/png",
        file_size=len(FILE_CONTENT),
        caption="Cleanup test attachment",
    )

    context["db"].add(attachment)
    context["db"].flush()

    if commit:
        context["db"].commit()

    return attachment


def run_cleanup(context, **overrides):
    options = {
        "db": context["db"],
        "storage": context["storage"],
        "cleanup_enabled": True,
        "grace_seconds": GRACE_SECONDS,
        "max_delete_files": 100,
        "now": context["now"],
    }

    options.update(overrides)

    return cleanup_orphaned_attachments(
        **options,
    )


def file_exists(context, storage_key):
    return context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Configuration protection
# ============================================================


def test_cleanup_disabled_is_rejected(cleanup_context):
    context = cleanup_context

    storage_key = create_file(context)

    with pytest.raises(
        ValueError,
        match="Attachment cleanup is disabled",
    ):
        run_cleanup(
            context,
            cleanup_enabled=False,
        )

    assert file_exists(context, storage_key)


def test_invalid_grace_period_is_rejected(cleanup_context):
    with pytest.raises(
        ValueError,
        match="Cleanup grace period",
    ):
        run_cleanup(
            cleanup_context,
            grace_seconds=3600,
        )


@pytest.mark.parametrize(
    "limit",
    [0, -1, 1001],
)
def test_invalid_deletion_limit_is_rejected(
    cleanup_context,
    limit,
):
    with pytest.raises(
        ValueError,
        match="Invalid cleanup deletion limit",
    ):
        run_cleanup(
            cleanup_context,
            max_delete_files=limit,
        )


def test_naive_datetime_is_rejected(cleanup_context):
    context = cleanup_context

    with pytest.raises(
        ValueError,
        match="Current time must be timezone-aware",
    ):
        run_cleanup(
            context,
            now=context["now"].replace(tzinfo=None),
        )


def test_existing_transaction_is_rejected(cleanup_context):
    context = cleanup_context

    with context["db"].begin(), pytest.raises(
        ValueError,
        match="dedicated database session",
    ):
        run_cleanup(context)


# ============================================================
# Basic cleanup behavior
# ============================================================


def test_empty_storage_cleanup(cleanup_context):
    report = run_cleanup(cleanup_context)

    assert report.candidate_count == 0
    assert report.deleted_count == 0
    assert report.error_count == 0


def test_old_orphan_file_is_deleted(cleanup_context):
    context = cleanup_context

    storage_key = create_file(context)

    report = run_cleanup(context)

    assert report.candidate_count == 1
    assert report.deleted_count == 1
    assert report.deleted_files == [storage_key]
    assert report.error_count == 0

    assert not file_exists(context, storage_key)


def test_recent_orphan_file_is_preserved(cleanup_context):
    context = cleanup_context

    storage_key = create_file(
        context,
        age_seconds=60,
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0
    assert report.error_count == 0

    assert file_exists(context, storage_key)


def test_grace_period_boundary_is_preserved(cleanup_context):
    context = cleanup_context

    storage_key = create_file(
        context,
        age_seconds=GRACE_SECONDS,
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0

    assert file_exists(context, storage_key)


def test_healthy_attachment_is_preserved(cleanup_context):
    context = cleanup_context

    storage_key = create_file(context)

    create_attachment_record(
        context,
        storage_key,
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0
    assert report.error_count == 0

    assert file_exists(context, storage_key)


def test_other_provider_reference_is_preserved(
    cleanup_context,
):
    context = cleanup_context

    storage_key = create_file(context)

    create_attachment_record(
        context,
        storage_key,
        provider="r2",
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0

    assert file_exists(context, storage_key)


def test_missing_task_orphan_is_skipped(cleanup_context):
    context = cleanup_context

    storage_key = create_file(
        context,
        task_id=uuid4(),
    )

    report = run_cleanup(context)

    assert report.candidate_count == 1
    assert report.deleted_count == 0
    assert storage_key in report.skipped_files

    assert file_exists(context, storage_key)


def test_missing_physical_file_record_is_preserved(
    cleanup_context,
):
    context = cleanup_context

    storage_key = create_file(context)

    create_attachment_record(
        context,
        storage_key,
    )

    context["storage"].delete(
        storage_key=storage_key,
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0

    attachment = context["db"].scalar(
        select(TaskAttachment).where(
            TaskAttachment.storage_key == storage_key
        )
    )

    assert attachment is not None


# ============================================================
# Filesystem safety
# ============================================================


def test_symbolic_link_is_preserved(
    cleanup_context,
    tmp_path,
):
    context = cleanup_context

    external_file = tmp_path / "external.png"

    external_file.write_bytes(FILE_CONTENT)

    storage_key = (
        f"tasks/{context['task_id']}/{uuid4()}.png"
    )

    link_path = (
        context["storage"].root_path / storage_key
    )

    link_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    link_path.symlink_to(external_file)

    report = run_cleanup(context)

    assert report.deleted_count == 0

    assert link_path.is_symlink()
    assert external_file.exists()


def test_temporary_upload_file_is_preserved(
    cleanup_context,
):
    context = cleanup_context

    temporary_path = (
        context["storage"].root_path
        / "tasks"
        / str(context["task_id"])
        / ".upload-test.tmp"
    )

    temporary_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    temporary_path.write_bytes(FILE_CONTENT)

    report = run_cleanup(context)

    assert report.deleted_count == 0

    assert temporary_path.exists()


def test_modified_file_after_scan_is_preserved(
    cleanup_context,
    monkeypatch,
):
    context = cleanup_context

    storage_key = create_file(context)

    original_reconcile = (
        attachment_cleanup_service.reconcile_attachments
    )

    def reconcile_and_modify(**kwargs):
        report = original_reconcile(**kwargs)

        file_path = (
            context["storage"].root_path / storage_key
        )

        modified_at = context["now"].timestamp()

        os.utime(
            file_path,
            (modified_at, modified_at),
        )

        return report

    monkeypatch.setattr(
        attachment_cleanup_service,
        "reconcile_attachments",
        reconcile_and_modify,
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0
    assert storage_key in report.skipped_files

    assert file_exists(context, storage_key)


def test_reference_created_after_scan_is_preserved(
    cleanup_context,
    monkeypatch,
):
    context = cleanup_context

    storage_key = create_file(context)

    original_reconcile = (
        attachment_cleanup_service.reconcile_attachments
    )

    def reconcile_and_reference(**kwargs):
        report = original_reconcile(**kwargs)

        create_attachment_record(
            context,
            storage_key,
            commit=False,
        )

        return report

    monkeypatch.setattr(
        attachment_cleanup_service,
        "reconcile_attachments",
        reconcile_and_reference,
    )

    report = run_cleanup(context)

    assert report.deleted_count == 0
    assert storage_key in report.skipped_files

    assert file_exists(context, storage_key)


# ============================================================
# Failure handling
# ============================================================


def test_reconciliation_error_aborts_cleanup(
    cleanup_context,
    monkeypatch,
):
    context = cleanup_context

    storage_key = create_file(context)

    def fail_reconciliation(**kwargs):
        return ReconciliationReport(
            orphaned_files=[storage_key],
            errors=["Simulated reconciliation failure"],
        )

    monkeypatch.setattr(
        attachment_cleanup_service,
        "reconcile_attachments",
        fail_reconciliation,
    )

    report = run_cleanup(context)

    assert report.error_count == 1
    assert report.deleted_count == 0

    assert file_exists(context, storage_key)


def test_storage_deletion_failure_stops_cleanup(
    cleanup_context,
    monkeypatch,
):
    context = cleanup_context

    storage_keys = [
        create_file(context),
        create_file(context),
    ]

    def fail_delete(*args, **kwargs):
        raise StorageError(
            "Simulated deletion failure"
        )

    monkeypatch.setattr(
        context["storage"],
        "delete",
        fail_delete,
    )

    report = run_cleanup(context)

    assert report.candidate_count == 2
    assert report.deleted_count == 0
    assert report.error_count == 1
    assert len(report.deferred_files) == 1

    for storage_key in storage_keys:
        assert file_exists(context, storage_key)


# ============================================================
# Deletion limits and repeated cleanup
# ============================================================


def test_maximum_deletion_limit_is_enforced(
    cleanup_context,
):
    context = cleanup_context

    storage_keys = [
        create_file(context)
        for _ in range(3)
    ]

    report = run_cleanup(
        context,
        max_delete_files=2,
    )

    assert report.candidate_count == 3
    assert report.deleted_count == 2
    assert len(report.deferred_files) == 1
    assert report.error_count == 0

    remaining_files = [
        key
        for key in storage_keys
        if file_exists(context, key)
    ]

    assert len(remaining_files) == 1


def test_repeated_cleanup_is_safe(cleanup_context):
    context = cleanup_context

    storage_key = create_file(context)

    first_report = run_cleanup(context)

    second_report = run_cleanup(context)

    assert first_report.deleted_count == 1
    assert second_report.deleted_count == 0

    assert second_report.error_count == 0

    assert not file_exists(context, storage_key)


def test_cleanup_report_serialization(cleanup_context):
    context = cleanup_context

    storage_key = create_file(context)

    report = run_cleanup(context)

    result = report.to_dict()

    assert result["candidate_count"] == 1
    assert result["deleted_count"] == 1
    assert result["skipped_count"] == 0
    assert result["deferred_count"] == 0
    assert result["error_count"] == 0
    assert result["deleted_files"] == [storage_key]
