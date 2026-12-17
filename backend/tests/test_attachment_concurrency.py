from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier
from uuid import uuid4

import pytest
from conftest import TestingSessionLocal
from fastapi import HTTPException
from PIL import Image
from sqlalchemy import delete, select, text

from app.core.security import hash_password
from app.models.task import Task, TaskPriority, TaskStatus
from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services.local_storage_service import LocalStorageService
from app.services.task_attachment_service import (
    AttachmentLimits,
    upload_attachment,
)


def create_image():
    stream = BytesIO()

    with Image.new("RGB", (100, 100), color="blue") as image:
        image.save(stream, format="PNG")

    return stream.getvalue()


@pytest.fixture
def concurrency_context(tmp_path):
    storage_path = tmp_path / "attachments"

    storage = LocalStorageService(
        root_path=storage_path,
    )

    user_id = uuid4()
    task_ids = [uuid4(), uuid4()]

    with TestingSessionLocal() as db:
        database_name = db.execute(
            text("SELECT current_database()")
        ).scalar_one()

        assert database_name == "task_tracker_test"

        user = User(
            id=user_id,
            full_name="Concurrency Test Member",
            email=f"concurrency-{uuid4().hex}@example.com",
            hashed_password=hash_password("TestPassword123!"),
            role=UserRole.MEMBER,
            is_active=True,
        )

        db.add(user)
        db.flush()

        for task_id in task_ids:
            task = Task(
                id=task_id,
                title="Concurrent Attachment Test",
                status=TaskStatus.TODO,
                priority=TaskPriority.MEDIUM,
                created_by=user_id,
                assignee_id=user_id,
            )

            db.add(task)

        db.commit()

    try:
        yield {
            "user_id": user_id,
            "task_id": task_ids[0],
            "task_ids": task_ids,
            "storage": storage,
            "storage_path": storage_path,
        }

    finally:
        with TestingSessionLocal() as db:
            attachments = db.scalars(
                select(TaskAttachment).where(
                    TaskAttachment.task_id.in_(task_ids)
                )
            ).all()

            storage_keys = [
                attachment.storage_key
                for attachment in attachments
            ]

            db.execute(
                delete(TaskAttachment).where(
                    TaskAttachment.task_id.in_(task_ids)
                )
            )

            db.execute(
                delete(Task).where(
                    Task.id.in_(task_ids)
                )
            )

            db.execute(
                delete(User).where(
                    User.id == user_id
                )
            )

            db.commit()

        for storage_key in storage_keys:
            storage.delete(storage_key=storage_key)


def perform_upload(
    context,
    task_id,
    limits,
    barrier=None,
):
    content = create_image()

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

        if barrier is not None:
            barrier.wait(timeout=15)

        try:
            attachment = upload_attachment(
                db=db,
                task_id=task_id,
                current_user=user,
                storage=context["storage"],
                limits=limits,
                file=BytesIO(content),
                file_name=f"{uuid4().hex}.png",
                content_type="image/png",
                caption="Concurrent upload",
            )

            return {
                "status": 201,
                "attachment_id": attachment.id,
                "storage_key": attachment.storage_key,
            }

        except HTTPException as exc:
            db.rollback()

            return {
                "status": exc.status_code,
                "detail": exc.detail,
            }


def run_parallel_uploads(
    context,
    task_ids,
    limits,
):
    barrier = Barrier(len(task_ids))

    with ThreadPoolExecutor(
        max_workers=len(task_ids)
    ) as executor:
        futures = [
            executor.submit(
                perform_upload,
                context,
                task_id,
                limits,
                barrier,
            )
            for task_id in task_ids
        ]

        return [
            future.result(timeout=45)
            for future in futures
        ]


def get_attachment_records(task_ids):
    with TestingSessionLocal() as db:
        return list(
            db.scalars(
                select(TaskAttachment).where(
                    TaskAttachment.task_id.in_(task_ids)
                )
            ).all()
        )


def assert_storage_consistency(context):
    attachments = get_attachment_records(
        context["task_ids"]
    )

    expected_keys = {
        attachment.storage_key
        for attachment in attachments
    }

    actual_keys = {
        path.relative_to(
            context["storage_path"]
        ).as_posix()
        for path in context["storage_path"].rglob("*")
        if path.is_file()
    }

    assert actual_keys == expected_keys

    for storage_key in expected_keys:
        assert context["storage"].exists(
            storage_key=storage_key
        )


def test_concurrent_uploads_respect_attachment_count_limit(
    concurrency_context,
):
    context = concurrency_context
    task_id = context["task_id"]

    limits = AttachmentLimits(
        max_files=10,
    )

    # Populate nine of the ten available attachment slots.
    for _ in range(9):
        result = perform_upload(
            context,
            task_id,
            limits,
        )

        assert result["status"] == 201, result

    # Two simultaneous uploads compete for the last slot.
    results = run_parallel_uploads(
        context,
        [task_id, task_id],
        limits,
    )

    statuses = sorted(
        result["status"]
        for result in results
    )

    assert statuses == [201, 409], results

    attachments = get_attachment_records(
        [task_id]
    )

    assert len(attachments) == 10

    assert_storage_consistency(context)


def test_concurrent_uploads_respect_total_size_limit(
    concurrency_context,
):
    context = concurrency_context
    task_id = context["task_id"]

    file_size = len(create_image())

    limits = AttachmentLimits(
        max_files=10,
        max_total_size=(file_size * 2) - 1,
    )

    results = run_parallel_uploads(
        context,
        [task_id, task_id],
        limits,
    )

    statuses = sorted(
        result["status"]
        for result in results
    )

    assert statuses == [201, 413], results

    attachments = get_attachment_records(
        [task_id]
    )

    assert len(attachments) == 1

    assert sum(
        attachment.file_size
        for attachment in attachments
    ) == file_size

    assert_storage_consistency(context)


def test_concurrent_uploads_within_limits_succeed(
    concurrency_context,
):
    context = concurrency_context
    task_id = context["task_id"]

    limits = AttachmentLimits(
        max_files=10,
    )

    results = run_parallel_uploads(
        context,
        [task_id, task_id],
        limits,
    )

    statuses = sorted(
        result["status"]
        for result in results
    )

    assert statuses == [201, 201], results

    attachments = get_attachment_records(
        [task_id]
    )

    assert len(attachments) == 2

    assert len({
        attachment.id
        for attachment in attachments
    }) == 2

    assert len({
        attachment.storage_key
        for attachment in attachments
    }) == 2

    assert_storage_consistency(context)


def test_concurrent_uploads_to_different_tasks_succeed(
    concurrency_context,
):
    context = concurrency_context

    first_task_id, second_task_id = context["task_ids"]

    limits = AttachmentLimits(
        max_files=1,
    )

    results = run_parallel_uploads(
        context,
        [first_task_id, second_task_id],
        limits,
    )

    statuses = sorted(
        result["status"]
        for result in results
    )

    assert statuses == [201, 201], results

    first_task_attachments = get_attachment_records(
        [first_task_id]
    )

    second_task_attachments = get_attachment_records(
        [second_task_id]
    )

    assert len(first_task_attachments) == 1
    assert len(second_task_attachments) == 1

    assert_storage_consistency(context)
