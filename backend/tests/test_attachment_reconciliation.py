
import os
from datetime import UTC, datetime, timedelta
from io import BytesIO
from uuid import uuid4

import pytest
from PIL import Image
from sqlalchemy import select

from app.core.security import hash_password
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services.attachment_reconciliation_service import (
    reconcile_attachments,
)
from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import StorageError
from app.services.task_attachment_service import (
    AttachmentLimits,
    upload_attachment,
)

GRACE_SECONDS = 86400


def create_image():
    stream = BytesIO()

    with Image.new("RGB", (100, 100), color="blue") as image:
        image.save(stream, format="PNG")

    return stream.getvalue()


@pytest.fixture
def reconciliation_context(db_session, tmp_path):
    storage_path = tmp_path / "attachments"

    storage = LocalStorageService(
        root_path=storage_path,
    )

    user = User(
        id=uuid4(),
        full_name="Reconciliation Test Member",
        email=f"reconciliation-{uuid4().hex}@example.com",
        hashed_password=hash_password("TestPassword123!"),
        role=UserRole.MEMBER,
        is_active=True,
    )

    db_session.add(user)
    db_session.flush()

    task = Task(
        id=uuid4(),
        title="Attachment Reconciliation Test",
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
        "now": datetime.now(UTC),
    }


def create_attachment(context):
    return upload_attachment(
        db=context["db"],
        task_id=context["task_id"],
        current_user=context["user"],
        storage=context["storage"],
        limits=AttachmentLimits(),
        file=BytesIO(create_image()),
        file_name="evidence.png",
        content_type="image/png",
        caption="Reconciliation test",
    )


def create_orphan_file(
    context,
    *,
    age_seconds=172800,
):
    storage_key = (
        f"tasks/{context['task_id']}/{uuid4()}.png"
    )

    context["storage"].save(
        storage_key=storage_key,
        file=BytesIO(create_image()),
        content_type="image/png",
        max_size=10 * 1024 * 1024,
    )

    file_path = (
        context["storage_path"] / storage_key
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


def run_reconciliation(context):
    return reconcile_attachments(
        db=context["db"],
        storage=context["storage"],
        grace_seconds=GRACE_SECONDS,
        now=context["now"],
    )


def get_database_keys(context):
    return set(
        context["db"].scalars(
            select(TaskAttachment.storage_key)
        ).all()
    )


def get_physical_files(context):
    return {
        path.relative_to(
            context["storage_path"]
        ).as_posix()
        for path in context["storage_path"].rglob("*")
        if path.is_file()
    }


# ============================================================
# Empty database and storage
# ============================================================


def test_empty_storage_and_database(
    reconciliation_context,
):
    context = reconciliation_context

    report = run_reconciliation(context)

    assert report.database_count == 0
    assert report.storage_count == 0
    assert report.healthy_count == 0
    assert report.orphaned_count == 0
    assert report.missing_count == 0
    assert report.protected_count == 0
    assert report.error_count == 0


# ============================================================
# Healthy attachment
# ============================================================


def test_healthy_attachment_detected(
    reconciliation_context,
):
    context = reconciliation_context

    attachment = create_attachment(context)

    report = run_reconciliation(context)

    assert report.database_count == 1
    assert report.storage_count == 1
    assert report.healthy_count == 1

    assert report.healthy_files == [
        attachment.storage_key
    ]

    assert report.orphaned_count == 0
    assert report.missing_count == 0
    assert report.error_count == 0


# ============================================================
# Old orphaned file
# ============================================================


def test_old_orphan_file_detected(
    reconciliation_context,
):
    context = reconciliation_context

    storage_key = create_orphan_file(
        context,
        age_seconds=172800,
    )

    report = run_reconciliation(context)

    assert report.database_count == 0
    assert report.storage_count == 1
    assert report.orphaned_count == 1

    assert report.orphaned_files == [
        storage_key
    ]

    assert context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Recent file protection
# ============================================================


def test_recent_orphan_file_is_protected(
    reconciliation_context,
):
    context = reconciliation_context

    storage_key = create_orphan_file(
        context,
        age_seconds=60,
    )

    report = run_reconciliation(context)

    assert report.orphaned_count == 0
    assert report.protected_count == 1

    assert report.protected_files == [
        storage_key
    ]


# ============================================================
# Grace period boundary
# ============================================================


def test_grace_period_boundary_is_protected(
    reconciliation_context,
):
    context = reconciliation_context

    context["now"] = context["now"].replace(
        microsecond=0,
    )

    storage_key = create_orphan_file(
        context,
        age_seconds=GRACE_SECONDS,
    )

    report = run_reconciliation(context)

    assert report.orphaned_count == 0

    assert storage_key in report.protected_files


# ============================================================
# Missing physical attachment
# ============================================================


def test_missing_physical_file_detected(
    reconciliation_context,
):
    context = reconciliation_context

    attachment = create_attachment(context)

    storage_key = attachment.storage_key

    context["storage"].delete(
        storage_key=storage_key,
    )

    report = run_reconciliation(context)

    assert report.database_count == 1
    assert report.storage_count == 0
    assert report.missing_count == 1

    assert report.missing_files == [
        storage_key
    ]

    assert storage_key in get_database_keys(
        context
    )


# ============================================================
# Invalid storage key
# ============================================================


def test_invalid_storage_key_is_skipped(
    reconciliation_context,
):
    context = reconciliation_context

    invalid_path = (
        context["storage_path"]
        / "tasks"
        / str(context["task_id"])
        / "invalid.exe"
    )

    invalid_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    invalid_path.write_bytes(
        b"Invalid attachment"
    )

    report = run_reconciliation(context)

    storage_key = invalid_path.relative_to(
        context["storage_path"]
    ).as_posix()

    assert storage_key in report.skipped_files

    assert report.orphaned_count == 0

    assert invalid_path.exists()


# ============================================================
# Temporary upload file
# ============================================================


def test_temporary_upload_file_is_skipped(
    reconciliation_context,
):
    context = reconciliation_context

    temporary_path = (
        context["storage_path"]
        / "tasks"
        / str(context["task_id"])
        / ".upload-test.tmp"
    )

    temporary_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    temporary_path.write_bytes(
        b"Incomplete upload"
    )

    report = run_reconciliation(context)

    storage_key = temporary_path.relative_to(
        context["storage_path"]
    ).as_posix()

    assert storage_key in report.skipped_files

    assert report.orphaned_count == 0

    assert temporary_path.exists()


# ============================================================
# Symbolic link protection
# ============================================================


def test_symbolic_link_file_is_skipped(
    reconciliation_context,
    tmp_path,
):
    context = reconciliation_context

    external_file = (
        tmp_path / "external.png"
    )

    external_file.write_bytes(
        create_image()
    )

    storage_key = (
        f"tasks/{context['task_id']}/{uuid4()}.png"
    )

    link_path = (
        context["storage_path"] / storage_key
    )

    link_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    link_path.symlink_to(
        external_file
    )

    report = run_reconciliation(context)

    assert storage_key in report.skipped_files

    assert report.orphaned_count == 0

    assert link_path.is_symlink()
    assert external_file.exists()


def test_symbolic_link_directory_is_skipped(
    reconciliation_context,
    tmp_path,
):
    context = reconciliation_context

    external_directory = (
        tmp_path / "external-directory"
    )

    external_directory.mkdir()

    external_file = (
        external_directory / f"{uuid4()}.png"
    )

    external_file.write_bytes(
        create_image()
    )

    tasks_path = (
        context["storage_path"] / "tasks"
    )

    tasks_path.mkdir(
        exist_ok=True,
    )

    link_path = (
        tasks_path / str(context["task_id"])
    )

    link_path.symlink_to(
        external_directory,
        target_is_directory=True,
    )

    report = run_reconciliation(context)

    storage_key = link_path.relative_to(
        context["storage_path"]
    ).as_posix()

    assert storage_key in report.skipped_files

    assert report.storage_count == 0
    assert report.orphaned_count == 0

    assert external_file.exists()


# ============================================================
# Other storage provider protection
# ============================================================


def test_other_provider_reference_is_protected(
    reconciliation_context,
):
    context = reconciliation_context

    attachment = create_attachment(context)

    storage_key = attachment.storage_key

    attachment.storage_provider = "r2"

    context["db"].commit()

    file_path = (
        context["storage_path"] / storage_key
    )

    modified_at = (
        context["now"] - timedelta(days=2)
    ).timestamp()

    os.utime(
        file_path,
        (modified_at, modified_at),
    )

    report = run_reconciliation(context)

    assert report.database_count == 0
    assert report.storage_count == 1
    assert report.orphaned_count == 0
    assert report.protected_count == 1

    assert storage_key in report.protected_files


# ============================================================
# Storage verification failure
# ============================================================


def test_storage_verification_failure_is_reported(
    reconciliation_context,
    monkeypatch,
):
    context = reconciliation_context

    attachment = create_attachment(context)

    def fail_exists(*args, **kwargs):
        raise StorageError(
            "Simulated storage verification failure"
        )

    monkeypatch.setattr(
        context["storage"],
        "exists",
        fail_exists,
    )

    report = run_reconciliation(context)

    assert report.error_count == 1
    assert report.healthy_count == 0
    assert report.missing_count == 0

    assert (
        f"Unable to verify: {attachment.storage_key}"
        in report.errors
    )


# ============================================================
# Dry-run safety
# ============================================================


def test_dry_run_does_not_modify_files_or_records(
    reconciliation_context,
):
    context = reconciliation_context

    healthy_attachment = create_attachment(
        context
    )

    missing_attachment = create_attachment(
        context
    )

    context["storage"].delete(
        storage_key=missing_attachment.storage_key,
    )

    orphan_key = create_orphan_file(
        context,
        age_seconds=172800,
    )

    protected_key = create_orphan_file(
        context,
        age_seconds=60,
    )

    database_before = get_database_keys(
        context
    )

    files_before = get_physical_files(
        context
    )

    report = run_reconciliation(context)

    assert report.healthy_count == 1
    assert report.missing_count == 1
    assert report.orphaned_count == 1
    assert report.protected_count == 1
    assert report.error_count == 0

    assert (
        healthy_attachment.storage_key
        in report.healthy_files
    )

    assert (
        missing_attachment.storage_key
        in report.missing_files
    )

    assert orphan_key in report.orphaned_files

    assert protected_key in report.protected_files

    assert get_database_keys(
        context
    ) == database_before

    assert get_physical_files(
        context
    ) == files_before


# ============================================================
# Invalid reconciliation configuration
# ============================================================


def test_negative_grace_period_rejected(
    reconciliation_context,
):
    context = reconciliation_context

    with pytest.raises(
        ValueError,
        match="Grace period cannot be negative",
    ):
        reconcile_attachments(
            db=context["db"],
            storage=context["storage"],
            grace_seconds=-1,
        )


def test_naive_datetime_rejected(
    reconciliation_context,
):
    context = reconciliation_context

    naive_datetime = context["now"].replace(
        tzinfo=None,
    )

    with pytest.raises(
        ValueError,
        match="Current time must be timezone-aware",
    ):
        reconcile_attachments(
            db=context["db"],
            storage=context["storage"],
            now=naive_datetime,
        )


# ============================================================
# Report serialization
# ============================================================


def test_reconciliation_report_serialization(
    reconciliation_context,
):
    context = reconciliation_context

    attachment = create_attachment(context)

    report = run_reconciliation(context)

    result = report.to_dict()

    assert result["database_count"] == 1
    assert result["storage_count"] == 1
    assert result["healthy_count"] == 1
    assert result["orphaned_count"] == 0
    assert result["missing_count"] == 0
    assert result["protected_count"] == 0
    assert result["error_count"] == 0

    assert result["healthy_files"] == [
        attachment.storage_key
    ]

    assert result["errors"] == []
