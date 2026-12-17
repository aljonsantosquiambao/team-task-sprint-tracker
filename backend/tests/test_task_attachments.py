from io import BytesIO
from uuid import UUID, uuid4

import pytest
from PIL import Image
from pypdf import PdfWriter
from sqlalchemy import select

from app.api.attachment_deps import (
    get_attachment_limits,
    get_storage_service,
)
from app.core.security import create_access_token
from app.main import app
from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services.local_storage_service import LocalStorageService
from app.services.task_attachment_service import AttachmentLimits

BASE_URL = "/api/v1/tasks"

# ============================================================
# Fixtures and helper functions
# ============================================================


@pytest.fixture
def attachment_storage(client, tmp_path):
    storage = LocalStorageService(
        root_path=tmp_path / "attachments",
    )

    app.dependency_overrides[get_storage_service] = (
        lambda: storage
    )

    app.dependency_overrides[get_attachment_limits] = (
        lambda: AttachmentLimits()
    )

    yield storage

    app.dependency_overrides.pop(
        get_storage_service,
        None,
    )

    app.dependency_overrides.pop(
        get_attachment_limits,
        None,
    )


def register_member(client):
    email = f"attachment-{uuid4().hex}@example.com"
    password = "TestPassword123!"

    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Attachment Test Member",
            "email": email,
            "password": password,
        },
    )

    assert response.status_code == 201, response.text

    response = client.post(
        "/api/v1/auth/login",
        json={
            "email": email,
            "password": password,
        },
    )

    assert response.status_code == 200, response.text

    data = response.json()

    return {
        "id": data["user"]["id"],
        "headers": {
            "Authorization": f"Bearer {data['access_token']}",
        },
    }


def create_task(client, member):
    response = client.post(
        f"{BASE_URL}/",
        headers=member["headers"],
        json={
            "title": "Attachment Integration Test",
            "descriptions": [
                "Attachment evidence testing",
            ],
            "status": "TODO",
            "priority": "MEDIUM",
            "assignee_id": member["id"],
        },
    )

    assert response.status_code == 201, response.text

    return response.json()["data"]


def create_image():
    stream = BytesIO()

    with Image.new(
        "RGB",
        (100, 100),
        color="blue",
    ) as image:
        image.save(stream, format="PNG")

    return stream.getvalue()


def create_pdf():
    stream = BytesIO()

    writer = PdfWriter()

    writer.add_blank_page(
        width=595,
        height=842,
    )

    writer.write(stream)

    return stream.getvalue()


def upload_file(
    client,
    member,
    task_id,
    file_name="evidence.png",
    content_type="image/png",
    content=None,
    caption="Task evidence",
):
    if content is None:
        content = create_image()

    return client.post(
        f"{BASE_URL}/{task_id}/attachments",
        headers=member["headers"],
        files={
            "file": (
                file_name,
                content,
                content_type,
            ),
        },
        data={
            "caption": caption,
        },
    )


@pytest.fixture
def attachment_context(client, attachment_storage):
    member = register_member(client)

    task = create_task(
        client,
        member,
    )

    return {
        "member": member,
        "task": task,
        "task_id": task["id"],
        "storage": attachment_storage,
    }


@pytest.fixture
def uploaded_attachment(client, attachment_context):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
    )

    assert response.status_code == 201, response.text

    return {
        **context,
        "attachment": response.json()["data"],
    }


# ============================================================
# Upload tests
# ============================================================


def test_upload_image_successfully(
    client,
    attachment_context,
    db_session,
):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
    )

    assert response.status_code == 201, response.text

    data = response.json()["data"]

    assert data["file_name"] == "evidence.png"
    assert data["content_type"] == "image/png"
    assert data["caption"] == "Task evidence"
    assert data["task_id"] == context["task_id"]
    assert data["uploaded_by"] == context["member"]["id"]
    assert data["file_size"] > 0

    # Internal storage information must not be exposed.
    assert "storage_key" not in data
    assert "storage_provider" not in data

    attachment = db_session.scalar(
        select(TaskAttachment).where(
            TaskAttachment.id == UUID(data["id"]),
        ),
    )

    assert attachment is not None

    assert context["storage"].exists(
        storage_key=attachment.storage_key,
    )


def test_upload_pdf_successfully(
    client,
    attachment_context,
):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        file_name="report.pdf",
        content_type="application/pdf",
        content=create_pdf(),
    )

    assert response.status_code == 201, response.text

    data = response.json()["data"]

    assert data["file_name"] == "report.pdf"
    assert data["content_type"] == "application/pdf"
    assert data["file_size"] > 0


# ============================================================
# Retrieval tests
# ============================================================


def test_list_attachments(
    client,
    uploaded_attachment,
):
    context = uploaded_attachment

    response = client.get(
        f"{BASE_URL}/{context['task_id']}/attachments",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 200, response.text

    result = response.json()

    assert result["meta"]["total"] == 1
    assert result["meta"]["max_files"] == 10

    assert (
        result["meta"]["total_size"]
        == context["attachment"]["file_size"]
    )

    assert (
        result["data"][0]["id"]
        == context["attachment"]["id"]
    )


def test_get_attachment_metadata(
    client,
    uploaded_attachment,
):
    context = uploaded_attachment
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 200, response.text

    data = response.json()["data"]

    assert data["id"] == attachment_id
    assert data["file_name"] == "evidence.png"
    assert "storage_key" not in data


# ============================================================
# Download tests
# ============================================================


def test_download_attachment(
    client,
    uploaded_attachment,
):
    context = uploaded_attachment
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/"
        f"{attachment_id}/download",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 200, response.text

    assert response.content == create_image()

    assert response.headers["content-type"] == "image/png"

    assert (
        response.headers["x-content-type-options"]
        == "nosniff"
    )

    assert (
        "attachment;"
        in response.headers["content-disposition"]
    )

    assert (
        "no-store"
        in response.headers["cache-control"]
    )

    assert int(
        response.headers["content-length"],
    ) == len(response.content)


# ============================================================
# Update tests
# ============================================================


def test_update_attachment_caption(
    client,
    uploaded_attachment,
):
    context = uploaded_attachment
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.patch(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["member"]["headers"],
        json={
            "caption": "Updated accomplishment evidence",
        },
    )

    assert response.status_code == 200, response.text

    assert (
        response.json()["data"]["caption"]
        == "Updated accomplishment evidence"
    )


# ============================================================
# Delete tests
# ============================================================


def test_delete_attachment(
    client,
    uploaded_attachment,
    db_session,
):
    context = uploaded_attachment
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    attachment = db_session.scalar(
        select(TaskAttachment).where(
            TaskAttachment.id == UUID(attachment_id),
        ),
    )

    assert attachment is not None

    storage_key = attachment.storage_key

    response = client.delete(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 200, response.text

    db_session.expire_all()

    attachment = db_session.scalar(
        select(TaskAttachment).where(
            TaskAttachment.id == UUID(attachment_id),
        ),
    )

    assert attachment is None

    assert not context["storage"].exists(
        storage_key=storage_key,
    )


# ============================================================
# Authentication and authorization tests
# ============================================================


def test_unauthenticated_upload_rejected(
    client,
    attachment_context,
):
    task_id = attachment_context["task_id"]

    response = client.post(
        f"{BASE_URL}/{task_id}/attachments",
        files={
            "file": (
                "evidence.png",
                create_image(),
                "image/png",
            ),
        },
    )

    assert response.status_code == 401, response.text


@pytest.mark.parametrize(
    ("method", "suffix"),
    [
        ("get", ""),
        ("get", "/{attachment_id}"),
        ("get", "/{attachment_id}/download"),
        ("patch", "/{attachment_id}"),
        ("delete", "/{attachment_id}"),
    ],
)
def test_other_member_cannot_access_attachment(
    client,
    uploaded_attachment,
    method,
    suffix,
):
    context = uploaded_attachment

    other_member = register_member(client)

    suffix = suffix.format(
        attachment_id=context["attachment"]["id"],
    )

    url = (
        f"{BASE_URL}/{context['task_id']}"
        f"/attachments{suffix}"
    )

    kwargs = {
        "headers": other_member["headers"],
    }

    if method == "patch":
        kwargs["json"] = {
            "caption": "Unauthorized update",
        }

    response = client.request(
        method,
        url,
        **kwargs,
    )

    assert response.status_code == 403, response.text


def test_other_member_cannot_upload_attachment(
    client,
    attachment_context,
):
    other_member = register_member(client)

    response = upload_file(
        client,
        other_member,
        attachment_context["task_id"],
    )

    assert response.status_code == 403, response.text


# ============================================================
# File validation tests
# ============================================================


def test_unsupported_file_type_rejected(
    client,
    attachment_context,
):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        file_name="sample.exe",
        content_type="application/octet-stream",
        content=b"Invalid attachment",
    )

    assert response.status_code == 415, response.text


def test_fake_image_rejected(
    client,
    attachment_context,
):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        content=b"This is not an image",
    )

    assert response.status_code == 422, response.text


def test_empty_attachment_rejected(
    client,
    attachment_context,
):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        content=b"",
    )

    assert response.status_code == 422, response.text


def test_oversized_attachment_rejected(
    client,
    attachment_context,
):
    context = attachment_context

    app.dependency_overrides[get_attachment_limits] = (
        lambda: AttachmentLimits(
            max_file_size=100,
        )
    )

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
    )

    assert response.status_code == 422, response.text


# ============================================================
# Attachment limit tests
# ============================================================


def test_attachment_count_limit(
    client,
    attachment_context,
):
    context = attachment_context

    app.dependency_overrides[get_attachment_limits] = (
        lambda: AttachmentLimits(
            max_files=2,
        )
    )

    for _ in range(2):
        response = upload_file(
            client,
            context["member"],
            context["task_id"],
        )

        assert response.status_code == 201, response.text

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
    )

    assert response.status_code == 409, response.text


def test_total_attachment_size_limit(
    client,
    attachment_context,
):
    context = attachment_context

    image = create_image()

    app.dependency_overrides[get_attachment_limits] = (
        lambda: AttachmentLimits(
            max_total_size=len(image) + 1,
        )
    )

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        content=image,
    )

    assert response.status_code == 201, response.text

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        content=image,
    )

    assert response.status_code == 413, response.text


def test_caption_length_limit(
    client,
    attachment_context,
):
    context = attachment_context

    response = upload_file(
        client,
        context["member"],
        context["task_id"],
        caption="a" * 501,
    )

    assert response.status_code == 422, response.text


# ============================================================
# Resource isolation and missing file tests
# ============================================================


def test_nonexistent_attachment(
    client,
    attachment_context,
):
    context = attachment_context
    task_id = context["task_id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{uuid4()}",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 404, response.text


def test_attachment_cannot_be_accessed_using_wrong_task(
    client,
    uploaded_attachment,
):
    context = uploaded_attachment

    another_task = create_task(
        client,
        context["member"],
    )

    task_id = another_task["id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 404, response.text


def test_missing_physical_file(
    client,
    uploaded_attachment,
    db_session,
):
    context = uploaded_attachment
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    attachment = db_session.scalar(
        select(TaskAttachment).where(
            TaskAttachment.id == UUID(attachment_id),
        ),
    )

    assert attachment is not None

    context["storage"].delete(
        storage_key=attachment.storage_key,
    )

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/"
        f"{attachment_id}/download",
        headers=context["member"]["headers"],
    )

    assert response.status_code == 404, response.text

# ============================================================
# Advanced RBAC fixtures and helpers
# ============================================================


def register_admin(client, db_session):
    member = register_member(client)

    user = db_session.get(
        User,
        UUID(member["id"]),
    )

    assert user is not None

    user.role = UserRole.ADMIN

    db_session.commit()
    db_session.refresh(user)

    access_token = create_access_token(
        user_id=user.id,
        token_version=user.token_version,
    )

    return {
        "id": str(user.id),
        "headers": {
            "Authorization": f"Bearer {access_token}",
        },
    }


@pytest.fixture
def rbac_context(
    client,
    db_session,
    attachment_storage,
):
    admin = register_admin(
        client,
        db_session,
    )

    creator = register_member(client)
    assignee = register_member(client)

    task = create_task(
        client,
        creator,
    )

    response = client.put(
        f"{BASE_URL}/{task['id']}",
        headers=admin["headers"],
        json={
            "assignee_id": assignee["id"],
        },
    )

    assert response.status_code == 200, response.text

    task = response.json()["data"]

    assert task["created_by"] == creator["id"]
    assert task["assignee_id"] == assignee["id"]

    response = upload_file(
        client,
        creator,
        task["id"],
    )

    assert response.status_code == 201, response.text

    return {
        "admin": admin,
        "creator": creator,
        "assignee": assignee,
        "task": task,
        "task_id": task["id"],
        "attachment": response.json()["data"],
        "storage": attachment_storage,
    }

# ============================================================
# Administrator attachment permissions
# ============================================================


def test_admin_can_upload_to_another_members_task(
    client,
    rbac_context,
):
    context = rbac_context

    response = upload_file(
        client,
        context["admin"],
        context["task_id"],
    )

    assert response.status_code == 201, response.text

    assert (
        response.json()["data"]["uploaded_by"]
        == context["admin"]["id"]
    )


def test_admin_can_list_another_members_attachments(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text
    assert response.json()["meta"]["total"] == 1


def test_admin_can_view_another_members_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text

    assert response.json()["data"]["id"] == attachment_id


def test_admin_can_download_another_members_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/"
        f"{attachment_id}/download",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text
    assert response.content == create_image()


def test_admin_can_update_another_members_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.patch(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["admin"]["headers"],
        json={
            "caption": "Updated by administrator",
        },
    )

    assert response.status_code == 200, response.text

    assert (
        response.json()["data"]["caption"]
        == "Updated by administrator"
    )


def test_admin_can_delete_another_members_attachment(
    client,
    rbac_context,
    db_session,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    attachment = db_session.get(
        TaskAttachment,
        UUID(attachment_id),
    )

    assert attachment is not None

    storage_key = attachment.storage_key

    response = client.delete(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text

    db_session.expire_all()

    assert db_session.get(
        TaskAttachment,
        UUID(attachment_id),
    ) is None

    assert not context["storage"].exists(
        storage_key=storage_key,
    )

# ============================================================
# Assigned member attachment permissions
# ============================================================


def test_assignee_can_upload_attachment(
    client,
    rbac_context,
):
    context = rbac_context

    response = upload_file(
        client,
        context["assignee"],
        context["task_id"],
    )

    assert response.status_code == 201, response.text

    assert (
        response.json()["data"]["uploaded_by"]
        == context["assignee"]["id"]
    )


def test_assignee_can_list_attachments(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments",
        headers=context["assignee"]["headers"],
    )

    assert response.status_code == 200, response.text
    assert response.json()["meta"]["total"] == 1


def test_assignee_can_view_attachment_metadata(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["assignee"]["headers"],
    )

    assert response.status_code == 200, response.text

    assert response.json()["data"]["id"] == attachment_id


def test_assignee_can_download_creators_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/"
        f"{attachment_id}/download",
        headers=context["assignee"]["headers"],
    )

    assert response.status_code == 200, response.text
    assert response.content == create_image()


def test_assignee_cannot_update_creators_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.patch(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["assignee"]["headers"],
        json={
            "caption": "Unauthorized modification",
        },
    )

    assert response.status_code == 403, response.text

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["creator"]["headers"],
    )

    assert response.status_code == 200, response.text
    assert response.json()["data"]["caption"] == "Task evidence"


def test_assignee_cannot_delete_creators_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.delete(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["assignee"]["headers"],
    )

    assert response.status_code == 403, response.text

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["creator"]["headers"],
    )

    assert response.status_code == 200, response.text


def test_assignee_can_update_own_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]

    response = upload_file(
        client,
        context["assignee"],
        task_id,
    )

    assert response.status_code == 201, response.text

    attachment_id = response.json()["data"]["id"]

    response = client.patch(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["assignee"]["headers"],
        json={
            "caption": "Updated by assigned member",
        },
    )

    assert response.status_code == 200, response.text

    assert (
        response.json()["data"]["caption"]
        == "Updated by assigned member"
    )


def test_assignee_can_delete_own_attachment(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]

    response = upload_file(
        client,
        context["assignee"],
        task_id,
    )

    assert response.status_code == 201, response.text

    attachment_id = response.json()["data"]["id"]

    response = client.delete(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["assignee"]["headers"],
    )

    assert response.status_code == 200, response.text

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["assignee"]["headers"],
    )

    assert response.status_code == 404, response.text

# ============================================================
# Task deletion protection
# ============================================================


def test_admin_cannot_delete_task_with_attachments(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]

    response = client.delete(
        f"{BASE_URL}/{task_id}",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 409, response.text

    response = client.get(
        f"{BASE_URL}/{task_id}/attachments",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text
    assert response.json()["meta"]["total"] == 1


def test_admin_can_delete_task_after_removing_attachments(
    client,
    rbac_context,
):
    context = rbac_context
    task_id = context["task_id"]
    attachment_id = context["attachment"]["id"]

    response = client.delete(
        f"{BASE_URL}/{task_id}/attachments/{attachment_id}",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text

    response = client.delete(
        f"{BASE_URL}/{task_id}",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 200, response.text

    response = client.get(
        f"{BASE_URL}/{task_id}",
        headers=context["admin"]["headers"],
    )

    assert response.status_code == 404, response.text
