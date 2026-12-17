
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from io import BytesIO
from threading import Barrier, Event
from uuid import UUID, uuid4

import pytest
from conftest import TestingSessionLocal
from sqlalchemy import delete, select, text

from app.core.security import hash_password
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services import attachment_cleanup_service
from app.services.attachment_cleanup_service import (
    cleanup_orphaned_attachments,
)
from app.services.local_storage_service import LocalStorageService

GRACE_SECONDS = 86400
FILE_CONTENT = b"Concurrent attachment cleanup test"


@pytest.fixture
def cleanup_concurrency_context(tmp_path):
    storage = LocalStorageService(
        root_path=tmp_path / "attachments",
    )

    user_id = uuid4()
    task_id = uuid4()

    with TestingSessionLocal.begin() as db:
        database_name = db.execute(
            text("SELECT current_database()")
        ).scalar_one()

        if database_name != "task_tracker_test":
            raise RuntimeError(
                "Concurrency tests require task_tracker_test"
            )

        user = User(
            id=user_id,
            full_name="Cleanup Concurrency Member",
            email=f"cleanup-{user_id.hex}@example.com",
            hashed_password=hash_password("TestPassword123!"),
            role=UserRole.MEMBER,
            is_active=True,
        )

        db.add(user)
        db.flush()

        task = Task(
            id=task_id,
            title="Concurrent Attachment Cleanup",
            status=TaskStatus.TODO,
            priority=TaskPriority.MEDIUM,
            created_by=user_id,
            assignee_id=user_id,
        )

        db.add(task)

    context = {
        "storage": storage,
        "user_id": user_id,
        "task_id": task_id,
        "now": datetime.now(UTC).replace(microsecond=0),
    }

    try:
        yield context

    finally:
        with TestingSessionLocal.begin() as db:
            db.execute(
                delete(TaskAttachment).where(
                    TaskAttachment.task_id == task_id
                )
            )

            db.execute(
                delete(Task).where(
                    Task.id == task_id
                )
            )

            db.execute(
                delete(User).where(
                    User.id == user_id
                )
            )


def create_old_orphan(context):
    attachment_id = uuid4()

    storage_key = (
        f"tasks/{context['task_id']}/{attachment_id}.png"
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
        context["now"].timestamp()
        - (GRACE_SECONDS * 2)
    )

    os.utime(
        file_path,
        (modified_at, modified_at),
    )

    return storage_key


def perform_cleanup(context):
    with TestingSessionLocal() as db:
        return cleanup_orphaned_attachments(
            db=db,
            storage=context["storage"],
            cleanup_enabled=True,
            grace_seconds=GRACE_SECONDS,
            max_delete_files=100,
            now=context["now"],
        )


def create_reference(context, storage_key, db):
    attachment_id = UUID(
        storage_key.split("/")[-1].split(".")[0]
    )

    attachment = TaskAttachment(
        id=attachment_id,
        task_id=context["task_id"],
        uploaded_by=context["user_id"],
        file_name="evidence.png",
        storage_key=storage_key,
        storage_provider="local",
        content_type="image/png",
        file_size=len(FILE_CONTENT),
        caption="Concurrent attachment reference",
    )

    db.add(attachment)
    db.flush()


def attachment_reference_exists(storage_key):
    with TestingSessionLocal() as db:
        attachment_id = db.scalar(
            select(TaskAttachment.id).where(
                TaskAttachment.storage_key == storage_key
            )
        )

        return attachment_id is not None


# ============================================================
# Concurrent cleanup workers
# ============================================================


def test_concurrent_cleanup_deletes_orphan_only_once(
    cleanup_concurrency_context,
    monkeypatch,
):
    context = cleanup_concurrency_context

    storage_key = create_old_orphan(context)

    barrier = Barrier(2)

    original_reconcile = (
        attachment_cleanup_service.reconcile_attachments
    )

    def synchronized_reconcile(**kwargs):
        report = original_reconcile(**kwargs)

        barrier.wait(timeout=10)

        return report

    monkeypatch.setattr(
        attachment_cleanup_service,
        "reconcile_attachments",
        synchronized_reconcile,
    )

    with ThreadPoolExecutor(max_workers=2) as executor:
        first_future = executor.submit(
            perform_cleanup,
            context,
        )

        second_future = executor.submit(
            perform_cleanup,
            context,
        )

        first_report = first_future.result(timeout=30)
        second_report = second_future.result(timeout=30)

    assert first_report.error_count == 0
    assert second_report.error_count == 0

    assert first_report.candidate_count == 1
    assert second_report.candidate_count == 1

    assert (
        first_report.deleted_count
        + second_report.deleted_count
        == 1
    )

    assert (
        first_report.skipped_count
        + second_report.skipped_count
        == 1
    )

    assert not context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Concurrent database reference creation
# ============================================================


def test_cleanup_preserves_concurrently_referenced_file(
    cleanup_concurrency_context,
    monkeypatch,
):
    context = cleanup_concurrency_context

    storage_key = create_old_orphan(context)

    scan_completed = Event()
    reference_committed = Event()

    original_reconcile = (
        attachment_cleanup_service.reconcile_attachments
    )

    def synchronized_reconcile(**kwargs):
        report = original_reconcile(**kwargs)

        scan_completed.set()

        if not reference_committed.wait(timeout=10):
            raise RuntimeError(
                "Reference transaction did not complete"
            )

        return report

    def reference_worker():
        if not scan_completed.wait(timeout=10):
            raise RuntimeError(
                "Reconciliation scan did not complete"
            )

        with TestingSessionLocal.begin() as db:
            db.execute(
                text("SET LOCAL lock_timeout = '5s'")
            )

            db.execute(
                text("SET LOCAL statement_timeout = '15s'")
            )

            locked_task = db.scalar(
                select(Task.id)
                .where(Task.id == context["task_id"])
                .with_for_update()
            )

            assert locked_task == context["task_id"]

            create_reference(
                context,
                storage_key,
                db,
            )

        reference_committed.set()

    monkeypatch.setattr(
        attachment_cleanup_service,
        "reconcile_attachments",
        synchronized_reconcile,
    )

    with ThreadPoolExecutor(max_workers=2) as executor:
        cleanup_future = executor.submit(
            perform_cleanup,
            context,
        )

        reference_future = executor.submit(
            reference_worker,
        )

        reference_future.result(timeout=30)

        report = cleanup_future.result(timeout=30)

    assert report.candidate_count == 1
    assert report.deleted_count == 0
    assert report.skipped_count == 1
    assert report.error_count == 0

    assert storage_key in report.skipped_files

    assert attachment_reference_exists(storage_key)

    assert context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Concurrent file modification
# ============================================================


def test_cleanup_preserves_concurrently_modified_file(
    cleanup_concurrency_context,
    monkeypatch,
):
    context = cleanup_concurrency_context

    storage_key = create_old_orphan(context)

    scan_completed = Event()
    file_modified = Event()

    original_reconcile = (
        attachment_cleanup_service.reconcile_attachments
    )

    def synchronized_reconcile(**kwargs):
        report = original_reconcile(**kwargs)

        scan_completed.set()

        if not file_modified.wait(timeout=10):
            raise RuntimeError(
                "Concurrent file modification did not complete"
            )

        return report

    def modification_worker():
        if not scan_completed.wait(timeout=10):
            raise RuntimeError(
                "Reconciliation scan did not complete"
            )

        file_path = (
            context["storage"].root_path / storage_key
        )

        modified_at = context["now"].timestamp()

        os.utime(
            file_path,
            (modified_at, modified_at),
        )

        file_modified.set()

    monkeypatch.setattr(
        attachment_cleanup_service,
        "reconcile_attachments",
        synchronized_reconcile,
    )

    with ThreadPoolExecutor(max_workers=2) as executor:
        cleanup_future = executor.submit(
            perform_cleanup,
            context,
        )

        modification_future = executor.submit(
            modification_worker,
        )

        modification_future.result(timeout=30)

        report = cleanup_future.result(timeout=30)

    assert report.candidate_count == 1
    assert report.deleted_count == 0
    assert report.skipped_count == 1
    assert report.error_count == 0

    assert context["storage"].exists(
        storage_key=storage_key,
    )
