
import logging

from fastapi import HTTPException, status

from app.core.config import settings
from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import (
    StorageError,
    StorageService,
)
from app.services.task_attachment_service import AttachmentLimits

logger = logging.getLogger(__name__)


def get_attachment_limits() -> AttachmentLimits:
    """Return attachment limits from application settings."""

    return AttachmentLimits(
        max_files=settings.ATTACHMENT_MAX_FILES_PER_TASK,
        max_file_size=settings.ATTACHMENT_MAX_FILE_SIZE,
        max_total_size=settings.ATTACHMENT_MAX_TOTAL_SIZE_PER_TASK,
        max_caption_length=settings.ATTACHMENT_MAX_CAPTION_LENGTH,
        allowed_content_types=frozenset(
            settings.ATTACHMENT_ALLOWED_CONTENT_TYPES
        ),
        allowed_extensions=frozenset(
            settings.ATTACHMENT_ALLOWED_EXTENSIONS
        ),
    )


def get_storage_service() -> StorageService:
    """Initialize the configured attachment storage provider."""

    provider = settings.STORAGE_PROVIDER

    if provider == "disabled":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Attachment storage is disabled",
        )

    if provider == "local":
        try:
            return LocalStorageService(
                root_path=settings.ATTACHMENT_STORAGE_PATH
            )

        except StorageError as exc:
            logger.exception(
                "Unable to initialize local attachment storage"
            )

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Attachment storage is unavailable",
            ) from exc

    if provider == "r2":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="R2 attachment storage is not yet configured",
        )

    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Unsupported attachment storage provider",
    )
