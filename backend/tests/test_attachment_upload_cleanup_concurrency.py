
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from io import BytesIO
from threading import Event
from time import monotonic, sleep
from uuid import uuid4

import pytest
from conftest import TestingSessionLocal
from sqlalchemy import select, text
from test_attachment_concurrency import (
    concurrency_context,  # noqa: F401
    create_image,
)

from app.models.task_attachment import TaskAttachment
from app.models.user import User
from app.services.attachment_cleanup_service import (
    cleanup_orphaned_attachments,
)
from app.services.task_attachment_service import (
    AttachmentLimits,
    upload_attachment,
)

GRACE_SECONDS = 86400


def age_file(context, storage_key):
    file_path = (
        context["storage"].root_path / storage_key
    )

    modified_at = (
        datetime.now(UTC).timestamp()
        - (GRACE_SECONDS * 2)
    )

    os.utime(
        file_path,
        (modified_at, modified_at),
    )


def create_old_orphan(context, task_id):
    storage_key = (
        f"tasks/{task_id}/{uuid4()}.png"
    )

    context["storage"].save(
        storage_key=storage_key,
        file=BytesIO(create_image()),
        content_type="image/png",
        max_size=1024 * 1024,
    )

    age_file(context, storage_key)

    return storage_key


def get_attachment_keys(task_id):
    with TestingSessionLocal() as db:
        return set(
            db.scalars(
                select(TaskAttachment.storage_key).where(
                    TaskAttachment.task_id == task_id
                )
            ).all()
        )


def perform_cleanup(context):
    with TestingSessionLocal() as db:
        return cleanup_orphaned_attachments(
            db=db,
            storage=context["storage"],
            cleanup_enabled=True,
            grace_seconds=GRACE_SECONDS,
            max_delete_files=100,
            now=datetime.now(UTC),
        )


def wait_for_blocked_transaction(
    blocking_pid,
    timeout=3,
):
    deadline = monotonic() + timeout

    with TestingSessionLocal() as db:
        while monotonic() < deadline:
            blocked_pid = db.execute(
                text(
                    """
                    SELECT pid
                    FROM pg_stat_activity
                    WHERE datname = current_database()
                    AND :blocking_pid = ANY(
                        pg_blocking_pids(pid)
                    )
                    LIMIT 1
                    """
                ),
                {"blocking_pid": blocking_pid},
            ).scalar_one_or_none()

            if blocked_pid is not None:
                return blocked_pid

            sleep(0.05)

    raise AssertionError(
        "Cleanup did not wait for the upload transaction"
    )


def perform_paused_upload(
    context,
    task_id,
    upload_ready,
    release_upload,
    upload_state,
    *,
    fail_commit=False,
    age_uploaded_file=True,
):
    with TestingSessionLocal() as db:
        db.execute(
            text("SET LOCAL lock_timeout = '10s'")
        )

        db.execute(
            text("SET LOCAL statement_timeout = '20s'")
        )

        user = db.get(
            User,
            context["user_id"],
        )

        assert user is not None

        upload_state["pid"] = db.execute(
            text("SELECT pg_backend_pid()")
        ).scalar_one()

        original_commit = db.commit

        def paused_commit():
            # The actual upload service has already
            # saved the file and flushed its metadata.
            storage_key = db.scalar(
                select(TaskAttachment.storage_key).where(
                    TaskAttachment.task_id == task_id
                )
            )

            assert storage_key is not None

            upload_state["storage_key"] = storage_key

            # Simulate an aged file belonging to a
            # long-running, uncommitted transaction.
            if age_uploaded_file:
                age_file(context, storage_key)

            upload_ready.set()

            if not release_upload.wait(timeout=15):
                raise RuntimeError(
                    "Upload release signal timed out"
                )

            if fail_commit:
                raise RuntimeError(
                    "Simulated upload commit failure"
                )

            original_commit()

        db.commit = paused_commit

        try:
            attachment = upload_attachment(
                db=db,
                task_id=task_id,
                current_user=user,
                storage=context["storage"],
                limits=AttachmentLimits(),
                file=BytesIO(create_image()),
                file_name="concurrent-upload.png",
                content_type="image/png",
                caption="Concurrent upload and cleanup",
            )

            return {
                "attachment_id": attachment.id,
                "storage_key": attachment.storage_key,
            }

        finally:
            db.commit = original_commit


# ============================================================
# Upload commit while cleanup waits
# ============================================================


def test_cleanup_waits_for_upload_commit(
    concurrency_context,  # noqa: F811
):
    context = concurrency_context
    task_id = context["task_id"]

    upload_ready = Event()
    release_upload = Event()
    upload_state = {}

    with ThreadPoolExecutor(max_workers=2) as executor:
        upload_future = executor.submit(
            perform_paused_upload,
            context,
            task_id,
            upload_ready,
            release_upload,
            upload_state,
        )

        try:
            assert upload_ready.wait(timeout=10)

            storage_key = upload_state["storage_key"]

            assert context["storage"].exists(
                storage_key=storage_key,
            )

            # The file exists, but its metadata is
            # not yet visible to other transactions.
            assert get_attachment_keys(task_id) == set()

            cleanup_future = executor.submit(
                perform_cleanup,
                context,
            )

            blocked_pid = wait_for_blocked_transaction(
                upload_state["pid"],
            )

            assert blocked_pid != upload_state["pid"]
            assert not cleanup_future.done()

            release_upload.set()

            upload_result = upload_future.result(
                timeout=20,
            )

            cleanup_report = cleanup_future.result(
                timeout=20,
            )

        finally:
            release_upload.set()

    assert cleanup_report.candidate_count == 1
    assert cleanup_report.deleted_count == 0
    assert cleanup_report.skipped_count == 1
    assert cleanup_report.error_count == 0

    assert storage_key in cleanup_report.skipped_files

    assert upload_result["storage_key"] == storage_key

    assert get_attachment_keys(task_id) == {
        storage_key,
    }

    assert context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Upload rollback while cleanup waits
# ============================================================


def test_cleanup_handles_upload_commit_failure(
    concurrency_context,  # noqa: F811
):
    context = concurrency_context
    task_id = context["task_id"]

    upload_ready = Event()
    release_upload = Event()
    upload_state = {}

    with ThreadPoolExecutor(max_workers=2) as executor:
        upload_future = executor.submit(
            perform_paused_upload,
            context,
            task_id,
            upload_ready,
            release_upload,
            upload_state,
            fail_commit=True,
        )

        try:
            assert upload_ready.wait(timeout=10)

            storage_key = upload_state["storage_key"]

            cleanup_future = executor.submit(
                perform_cleanup,
                context,
            )

            wait_for_blocked_transaction(
                upload_state["pid"],
            )

            assert not cleanup_future.done()

            release_upload.set()

            with pytest.raises(
                RuntimeError,
                match="Simulated upload commit failure",
            ):
                upload_future.result(timeout=20)

            cleanup_report = cleanup_future.result(
                timeout=20,
            )

        finally:
            release_upload.set()

    assert cleanup_report.candidate_count == 1
    assert cleanup_report.deleted_count == 1
    assert cleanup_report.error_count == 0

    assert storage_key in cleanup_report.deleted_files

    assert get_attachment_keys(task_id) == set()

    assert not context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Cleanup lock timeout
# ============================================================


def test_cleanup_lock_timeout_preserves_file(
    concurrency_context,  # noqa: F811
):
    context = concurrency_context
    task_id = context["task_id"]

    upload_ready = Event()
    release_upload = Event()
    upload_state = {}

    with ThreadPoolExecutor(max_workers=2) as executor:
        upload_future = executor.submit(
            perform_paused_upload,
            context,
            task_id,
            upload_ready,
            release_upload,
            upload_state,
        )

        try:
            assert upload_ready.wait(timeout=10)

            storage_key = upload_state["storage_key"]

            cleanup_future = executor.submit(
                perform_cleanup,
                context,
            )

            wait_for_blocked_transaction(
                upload_state["pid"],
            )

            # Do not release the upload lock.
            # Cleanup must reach its five-second timeout.
            cleanup_report = cleanup_future.result(
                timeout=12,
            )

            assert cleanup_report.candidate_count == 1
            assert cleanup_report.deleted_count == 0
            assert cleanup_report.error_count == 1

            assert context["storage"].exists(
                storage_key=storage_key,
            )

            assert not upload_future.done()

            release_upload.set()

            upload_result = upload_future.result(
                timeout=20,
            )

        finally:
            release_upload.set()

    assert upload_result["storage_key"] == storage_key

    assert get_attachment_keys(task_id) == {
        storage_key,
    }

    assert context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Independent task locking
# ============================================================


def test_upload_and_cleanup_on_different_tasks(
    concurrency_context,  # noqa: F811
):
    context = concurrency_context

    upload_task_id, cleanup_task_id = (
        context["task_ids"]
    )

    orphan_key = create_old_orphan(
        context,
        cleanup_task_id,
    )

    upload_ready = Event()
    release_upload = Event()
    upload_state = {}

    with ThreadPoolExecutor(max_workers=2) as executor:
        upload_future = executor.submit(
            perform_paused_upload,
            context,
            upload_task_id,
            upload_ready,
            release_upload,
            upload_state,
            age_uploaded_file=False,
        )

        try:
            assert upload_ready.wait(timeout=10)

            upload_key = upload_state["storage_key"]

            cleanup_future = executor.submit(
                perform_cleanup,
                context,
            )

            # Cleanup should complete without waiting
            # for the unrelated upload task's lock.
            cleanup_report = cleanup_future.result(
                timeout=4,
            )

            assert not upload_future.done()

            assert cleanup_report.candidate_count == 1
            assert cleanup_report.deleted_count == 1
            assert cleanup_report.error_count == 0

            assert orphan_key in cleanup_report.deleted_files

            assert not context["storage"].exists(
                storage_key=orphan_key,
            )

            assert context["storage"].exists(
                storage_key=upload_key,
            )

            release_upload.set()

            upload_result = upload_future.result(
                timeout=20,
            )

        finally:
            release_upload.set()

    assert upload_result["storage_key"] == upload_key

    assert get_attachment_keys(upload_task_id) == {
        upload_key,
    }

    assert get_attachment_keys(cleanup_task_id) == set()

    assert context["storage"].exists(
        storage_key=upload_key,
    )
