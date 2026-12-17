from pathlib import PurePosixPath
from uuid import UUID

from app.services.storage_service import StorageInvalidKeyError

CONTENT_TYPE_EXTENSIONS: dict[str, frozenset[str]] = {
    "image/png": frozenset({".png"}),
    "image/jpeg": frozenset({".jpg", ".jpeg"}),
    "image/webp": frozenset({".webp"}),
    "application/pdf": frozenset({".pdf"}),
}


def get_file_extension(
    file_name: str,
    content_type: str,
) -> str:
    """Return an allowed extension matching the content type."""

    if not file_name or not file_name.strip():
        raise StorageInvalidKeyError(
            "Attachment filename is required"
        )

    if len(file_name) > 255:
        raise StorageInvalidKeyError(
            "Attachment filename is too long"
        )

    if "/" in file_name or "\\" in file_name:
        raise StorageInvalidKeyError(
            "Attachment filename contains an invalid path"
        )

    if any(ord(character) < 32 or ord(character) == 127
           for character in file_name):
        raise StorageInvalidKeyError(
            "Attachment filename contains invalid characters"
        )

    extension = PurePosixPath(file_name).suffix.lower()

    allowed_extensions = CONTENT_TYPE_EXTENSIONS.get(
        content_type
    )

    if allowed_extensions is None:
        raise StorageInvalidKeyError(
            "Unsupported attachment content type"
        )

    if extension not in allowed_extensions:
        raise StorageInvalidKeyError(
            "File extension does not match the content type"
        )

    return extension


def generate_storage_key(
    *,
    task_id: UUID,
    attachment_id: UUID,
    file_name: str,
    content_type: str,
) -> str:
    """Generate a standardized attachment storage key."""

    if not isinstance(task_id, UUID):
        raise StorageInvalidKeyError("Invalid task ID")

    if not isinstance(attachment_id, UUID):
        raise StorageInvalidKeyError("Invalid attachment ID")

    extension = get_file_extension(
        file_name=file_name,
        content_type=content_type,
    )

    return f"tasks/{task_id}/{attachment_id}{extension}"