
import logging
from dataclasses import dataclass
from typing import BinaryIO
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.task_attachment import TaskAttachment
from app.models.user import User, UserRole
from app.services.storage_service import (
    StorageError,
    StorageFileNotFoundError,
    StorageService,
)
from app.services.task_service import get_task
from app.utils.file_validation import (
    FileValidationError,
    validate_file,
)
from app.utils.storage_key import generate_storage_key

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class AttachmentLimits:
    max_files: int = 10
    max_file_size: int = 10 * 1024 * 1024
    max_total_size: int = 100 * 1024 * 1024
    max_caption_length: int = 500

    allowed_content_types: frozenset[str] = frozenset({
        "image/png",
        "image/jpeg",
        "image/webp",
        "application/pdf",
    })

    allowed_extensions: frozenset[str] = frozenset({
        ".png",
        ".jpg",
        ".jpeg",
        ".webp",
        ".pdf",
    })


def validate_caption(
    caption: str | None,
    limits: AttachmentLimits,
) -> str | None:
    """Normalize and validate an attachment caption."""

    if caption is None:
        return None

    caption = caption.strip()

    if len(caption) > limits.max_caption_length:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=(
                "Attachment caption must not exceed "
                f"{limits.max_caption_length} characters"
            ),
        )

    if "\x00" in caption:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Attachment caption contains invalid characters",
        )

    return caption or None


def get_attachment_usage(
    db: Session,
    task_id: UUID,
) -> tuple[int, int]:
    """Return attachment count and total stored file size."""

    count, total_size = db.execute(
        select(
            func.count(TaskAttachment.id),
            func.coalesce(
                func.sum(TaskAttachment.file_size),
                0,
            ),
        ).where(
            TaskAttachment.task_id == task_id
        )
    ).one()

    return int(count), int(total_size)


def require_attachment_owner(
    attachment: TaskAttachment,
    current_user: User,
) -> None:
    """Allow administrators or the original uploader to modify."""

    if (
        current_user.role != UserRole.ADMIN
        and attachment.uploaded_by != current_user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Only administrators or the attachment uploader "
                "can modify this attachment"
            ),
        )


def get_attachment(
    db: Session,
    task_id: UUID,
    attachment_id: UUID,
    current_user: User,
    *,
    for_update: bool = False,
) -> TaskAttachment:
    """Retrieve an attachment after validating task access."""

    get_task(
        db,
        task_id,
        current_user,
        for_update=for_update,
    )

    query = select(TaskAttachment).where(
        TaskAttachment.id == attachment_id,
        TaskAttachment.task_id == task_id,
    )

    if for_update:
        query = (
            query.with_for_update()
            .execution_options(populate_existing=True)
        )

    attachment = db.scalar(query)

    if attachment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment not found",
        )

    return attachment


def list_attachments(
    db: Session,
    task_id: UUID,
    current_user: User,
    limits: AttachmentLimits,
) -> tuple[list[TaskAttachment], dict[str, int]]:
    """Retrieve attachments and configured storage limits."""

    get_task(
        db,
        task_id,
        current_user,
    )

    attachments = list(
        db.scalars(
            select(TaskAttachment)
            .where(TaskAttachment.task_id == task_id)
            .order_by(
                TaskAttachment.created_at.asc(),
                TaskAttachment.id.asc(),
            )
        ).all()
    )

    metadata = {
        "total": len(attachments),
        "total_size": sum(
            attachment.file_size
            for attachment in attachments
        ),
        "max_files": limits.max_files,
        "max_file_size": limits.max_file_size,
        "max_total_size": limits.max_total_size,
        "max_caption_length": limits.max_caption_length,
    }

    return attachments, metadata


def upload_attachment(
    *,
    db: Session,
    task_id: UUID,
    current_user: User,
    storage: StorageService,
    limits: AttachmentLimits,
    file: BinaryIO,
    file_name: str,
    content_type: str | None,
    caption: str | None = None,
) -> TaskAttachment:
    """Validate, store, and persist a task attachment."""

    storage_key: str | None = None
    file_saved = False
    attachment = None

    try:
        # Check authorization before processing file content.
        get_task(
            db,
            task_id,
            current_user,
        )

        caption = validate_caption(
            caption,
            limits,
        )

        if not content_type:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Attachment content type is required",
            )

        normalized_content_type = (
            content_type.strip().lower()
        )

        if (
            normalized_content_type
            not in limits.allowed_content_types
        ):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported attachment content type",
            )

        validated_file = validate_file(
            file=file,
            file_name=file_name,
            content_type=normalized_content_type,
            max_size=limits.max_file_size,
        )

        if (
            validated_file.extension
            not in limits.allowed_extensions
        ):
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail="Unsupported attachment file extension",
            )

        # Serialize attachment mutations for the same task.
        get_task(
            db,
            task_id,
            current_user,
            for_update=True,
        )

        attachment_count, total_size = get_attachment_usage(
            db,
            task_id,
        )

        if attachment_count >= limits.max_files:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Maximum number of attachments "
                    f"({limits.max_files}) reached"
                ),
            )

        if (
            total_size + validated_file.file_size
            > limits.max_total_size
        ):
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="Maximum total attachment size exceeded",
            )

        attachment_id = uuid4()

        storage_key = generate_storage_key(
            task_id=task_id,
            attachment_id=attachment_id,
            file_name=validated_file.file_name,
            content_type=validated_file.content_type,
        )

        file.seek(0)

        stored_file = storage.save(
            storage_key=storage_key,
            file=file,
            content_type=validated_file.content_type,
            max_size=limits.max_file_size,
        )

        file_saved = True

        if (
            stored_file.file_size
            != validated_file.file_size
        ):
            raise StorageError(
                "Stored file size differs from validated size"
            )

        attachment = TaskAttachment(
            id=attachment_id,
            task_id=task_id,
            uploaded_by=current_user.id,
            file_name=validated_file.file_name,
            storage_key=stored_file.storage_key,
            storage_provider=stored_file.storage_provider,
            content_type=validated_file.content_type,
            file_size=stored_file.file_size,
            caption=caption,
        )

        db.add(attachment)
        db.flush()

    except Exception as exc:
        db.rollback()

        if file_saved and storage_key is not None:
            try:
                storage.delete(storage_key=storage_key)
            except Exception:
                logger.exception(
                    "Failed to clean up attachment: %s",
                    storage_key,
                )

        if isinstance(exc, FileValidationError):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(exc),
            ) from exc

        if isinstance(exc, StorageError):
            logger.exception(
                "Attachment storage operation failed"
            )

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Attachment storage is unavailable",
            ) from exc

        raise

    # A commit failure can have an uncertain outcome.
    # Retain the file for reconciliation rather than risk
    # deleting a file whose metadata was committed.
    try:
        db.commit()

    except Exception:
        db.rollback()

        logger.exception(
            "Attachment commit failed; reconciliation required: %s",
            storage_key,
        )

        raise

    db.refresh(attachment)

    return attachment


def update_attachment(
    *,
    db: Session,
    task_id: UUID,
    attachment_id: UUID,
    current_user: User,
    limits: AttachmentLimits,
    caption: str | None,
) -> TaskAttachment:
    """Update an attachment caption."""

    try:
        attachment = get_attachment(
            db,
            task_id,
            attachment_id,
            current_user,
            for_update=True,
        )

        require_attachment_owner(
            attachment,
            current_user,
        )

        attachment.caption = validate_caption(
            caption,
            limits,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    db.refresh(attachment)

    return attachment


def verify_storage_provider(
    attachment: TaskAttachment,
    storage: StorageService,
) -> None:
    """Prevent access through an incorrect storage provider."""

    if attachment.storage_provider != storage.provider:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Attachment storage provider is unavailable",
        )


def download_attachment(
    *,
    db: Session,
    task_id: UUID,
    attachment_id: UUID,
    current_user: User,
    storage: StorageService,
) -> tuple[TaskAttachment, BinaryIO]:
    """Open an authorized attachment for download."""

    attachment = get_attachment(
        db,
        task_id,
        attachment_id,
        current_user,
    )

    verify_storage_provider(
        attachment,
        storage,
    )

    try:
        file = storage.open(
            storage_key=attachment.storage_key
        )

    except StorageFileNotFoundError as exc:
        logger.error(
            "Attachment file missing: %s",
            attachment.id,
        )

        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Attachment file not found",
        ) from exc

    except StorageError as exc:
        logger.exception(
            "Failed to open attachment: %s",
            attachment.id,
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Attachment storage is unavailable",
        ) from exc

    return attachment, file


def delete_attachment(
    *,
    db: Session,
    task_id: UUID,
    attachment_id: UUID,
    current_user: User,
    storage: StorageService,
) -> None:
    """Delete attachment metadata and clean up stored content."""

    try:
        attachment = get_attachment(
            db,
            task_id,
            attachment_id,
            current_user,
            for_update=True,
        )

        require_attachment_owner(
            attachment,
            current_user,
        )

        verify_storage_provider(
            attachment,
            storage,
        )

        storage_key = attachment.storage_key

        db.delete(attachment)
        db.commit()

    except Exception:
        db.rollback()
        raise

    # Delete physical content only after metadata is committed.
    try:
        storage.delete(storage_key=storage_key)

    except Exception:
        logger.exception(
            "Attachment metadata deleted, "
            "but storage cleanup failed: %s",
            storage_key,
        )
