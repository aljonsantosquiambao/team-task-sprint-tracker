
from collections.abc import Iterator
from typing import Annotated, BinaryIO
from urllib.parse import quote
from uuid import UUID

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    UploadFile,
    status,
)
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.attachment_deps import (
    get_attachment_limits,
    get_storage_service,
)
from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.user import User
from app.schemas.task_attachment import (
    TaskAttachmentDeleteResponse,
    TaskAttachmentListResponse,
    TaskAttachmentResponse,
    TaskAttachmentSingleResponse,
    TaskAttachmentUpdate,
)
from app.services.storage_service import StorageService
from app.services.task_attachment_service import (
    AttachmentLimits,
    delete_attachment,
    download_attachment,
    get_attachment,
    list_attachments,
    update_attachment,
    upload_attachment,
)

router = APIRouter()

DOWNLOAD_CHUNK_SIZE = 1024 * 1024

# Reusable FastAPI dependencies
DatabaseSession = Annotated[Session, Depends(get_db)]

CurrentUser = Annotated[User, Depends(get_current_user)]

AttachmentStorage = Annotated[
    StorageService,
    Depends(get_storage_service),
]

AttachmentLimitsDep = Annotated[
    AttachmentLimits,
    Depends(get_attachment_limits),
]

AttachmentFile = Annotated[UploadFile, File()]

AttachmentCaption = Annotated[
    str | None,
    Form(max_length=2000),
]


def stream_attachment(
    file: BinaryIO,
) -> Iterator[bytes]:
    """Stream attachment content and close the file afterward."""

    try:
        while True:
            chunk = file.read(DOWNLOAD_CHUNK_SIZE)

            if not chunk:
                break

            yield chunk

    finally:
        file.close()


@router.post(
    "/{task_id}/attachments",
    response_model=TaskAttachmentSingleResponse,
    status_code=status.HTTP_201_CREATED,
)
def upload_task_attachment(
    task_id: UUID,
    file: AttachmentFile,
    db: DatabaseSession,
    current_user: CurrentUser,
    storage: AttachmentStorage,
    limits: AttachmentLimitsDep,
    caption: AttachmentCaption = None,
):
    """Upload an attachment to an authorized task."""

    try:
        attachment = upload_attachment(
            db=db,
            task_id=task_id,
            current_user=current_user,
            storage=storage,
            limits=limits,
            file=file.file,
            file_name=file.filename or "",
            content_type=file.content_type,
            caption=caption,
        )

        return {
            "success": True,
            "message": "Attachment uploaded successfully",
            "data": TaskAttachmentResponse.model_validate(
                attachment
            ),
        }

    finally:
        file.file.close()


@router.get(
    "/{task_id}/attachments",
    response_model=TaskAttachmentListResponse,
)
def get_task_attachments(
    task_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    limits: AttachmentLimitsDep,
):
    """List attachments belonging to an authorized task."""

    attachments, metadata = list_attachments(
        db=db,
        task_id=task_id,
        current_user=current_user,
        limits=limits,
    )

    return {
        "success": True,
        "message": "Attachments retrieved successfully",
        "data": [
            TaskAttachmentResponse.model_validate(attachment)
            for attachment in attachments
        ],
        "meta": metadata,
    }


@router.get(
    "/{task_id}/attachments/{attachment_id}",
    response_model=TaskAttachmentSingleResponse,
)
def get_task_attachment_by_id(
    task_id: UUID,
    attachment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
):
    """Retrieve attachment metadata."""

    attachment = get_attachment(
        db=db,
        task_id=task_id,
        attachment_id=attachment_id,
        current_user=current_user,
    )

    return {
        "success": True,
        "message": "Attachment retrieved successfully",
        "data": TaskAttachmentResponse.model_validate(
            attachment
        ),
    }


@router.get(
    "/{task_id}/attachments/{attachment_id}/download",
    response_class=StreamingResponse,
)
def download_task_attachment(
    task_id: UUID,
    attachment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    storage: AttachmentStorage,
):
    """Download an authorized attachment."""

    attachment, file = download_attachment(
        db=db,
        task_id=task_id,
        attachment_id=attachment_id,
        current_user=current_user,
        storage=storage,
    )

    try:
        encoded_filename = quote(
            attachment.file_name,
            safe="",
        )

        headers = {
            "Content-Disposition": (
                "attachment; "
                f"filename*=UTF-8''{encoded_filename}"
            ),
            "Content-Length": str(attachment.file_size),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        }

        return StreamingResponse(
            stream_attachment(file),
            media_type=attachment.content_type,
            headers=headers,
        )

    except Exception:
        file.close()
        raise


@router.patch(
    "/{task_id}/attachments/{attachment_id}",
    response_model=TaskAttachmentSingleResponse,
)
def update_task_attachment(
    task_id: UUID,
    attachment_id: UUID,
    payload: TaskAttachmentUpdate,
    db: DatabaseSession,
    current_user: CurrentUser,
    limits: AttachmentLimitsDep,
):
    """Update an attachment caption."""

    attachment = update_attachment(
        db=db,
        task_id=task_id,
        attachment_id=attachment_id,
        current_user=current_user,
        limits=limits,
        caption=payload.caption,
    )

    return {
        "success": True,
        "message": "Attachment updated successfully",
        "data": TaskAttachmentResponse.model_validate(
            attachment
        ),
    }


@router.delete(
    "/{task_id}/attachments/{attachment_id}",
    response_model=TaskAttachmentDeleteResponse,
)
def delete_task_attachment(
    task_id: UUID,
    attachment_id: UUID,
    db: DatabaseSession,
    current_user: CurrentUser,
    storage: AttachmentStorage,
):
    """Delete an authorized attachment."""

    delete_attachment(
        db=db,
        task_id=task_id,
        attachment_id=attachment_id,
        current_user=current_user,
        storage=storage,
    )

    return {
        "success": True,
        "message": "Attachment deleted successfully",
        "data": None,
    }
