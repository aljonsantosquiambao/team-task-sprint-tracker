import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import BinaryIO

from app.services.storage_service import (
    StorageConfigurationError,
    StorageDeleteError,
    StorageEmptyFileError,
    StorageFileAlreadyExistsError,
    StorageFileNotFoundError,
    StorageFileTooLargeError,
    StorageInvalidKeyError,
    StorageProvider,
    StorageReadError,
    StorageService,
    StorageWriteError,
    StoredFile,
)


class LocalStorageService(StorageService):
    """Store attachments in a private local directory."""

    CHUNK_SIZE = 1024 * 1024

    KEY_PATTERN = re.compile(
        r"tasks/"
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-"
        r"[0-9a-f]{4}-[0-9a-f]{12}/"
        r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-"
        r"[0-9a-f]{4}-[0-9a-f]{12}"
        r"\.(png|jpg|jpeg|webp|pdf)"
    )

    def __init__(self, root_path: str | Path) -> None:
        try:
            self.root_path = Path(root_path).resolve()

            self.root_path.mkdir(
                parents=True,
                exist_ok=True,
            )

            if not self.root_path.is_dir():
                raise StorageConfigurationError(
                    "Attachment storage path is not a directory"
                )

        except (OSError, RuntimeError, ValueError) as exc:
            raise StorageConfigurationError(
                "Unable to initialize attachment storage"
            ) from exc

    @property
    def provider(self) -> StorageProvider:
        return "local"

    def _resolve_path(self, storage_key: str) -> Path:
        """Validate a storage key and resolve its local path."""

        if not storage_key or len(storage_key) > 500:
            raise StorageInvalidKeyError(
                "Invalid attachment storage key"
            )

        if self.KEY_PATTERN.fullmatch(storage_key) is None:
            raise StorageInvalidKeyError(
                "Invalid attachment storage key format"
            )

        try:
            candidate = self.root_path / storage_key
            resolved_path = candidate.resolve()

        except (OSError, RuntimeError, ValueError) as exc:
            raise StorageInvalidKeyError(
                "Unable to resolve attachment storage key"
            ) from exc

        if not resolved_path.is_relative_to(self.root_path):
            raise StorageInvalidKeyError(
                "Storage key points outside the storage directory"
            )

        if resolved_path != candidate:
            raise StorageInvalidKeyError(
                "Symbolic links are not allowed in storage keys"
            )

        return resolved_path

    def save(
        self,
        *,
        storage_key: str,
        file: BinaryIO,
        content_type: str,
        max_size: int,
    ) -> StoredFile:
        """Save a file without overwriting an existing attachment."""

        if max_size <= 0:
            raise StorageConfigurationError(
                "Maximum file size must be positive"
            )

        target_path = self._resolve_path(storage_key)
        temporary_path: Path | None = None
        file_size = 0

        try:
            target_path.parent.mkdir(
                parents=True,
                exist_ok=True,
            )

            if target_path.exists():
                raise StorageFileAlreadyExistsError(
                    "Attachment storage key already exists"
                )

            with NamedTemporaryFile(
                mode="wb",
                prefix=".upload-",
                suffix=".tmp",
                dir=target_path.parent,
                delete=False,
            ) as temporary_file:
                temporary_path = Path(temporary_file.name)

                while True:
                    chunk = file.read(self.CHUNK_SIZE)

                    if not chunk:
                        break

                    file_size += len(chunk)

                    if file_size > max_size:
                        raise StorageFileTooLargeError(
                            "Attachment exceeds the maximum file size"
                        )

                    temporary_file.write(chunk)

                if file_size == 0:
                    raise StorageEmptyFileError(
                        "Empty attachments are not allowed"
                    )

            # Publish the completed file without overwriting
            # an existing destination.
            target_path.hardlink_to(temporary_path)

            return StoredFile(
                storage_key=storage_key,
                storage_provider=self.provider,
                file_size=file_size,
                content_type=content_type,
            )

        except FileExistsError as exc:
            raise StorageFileAlreadyExistsError(
                "Attachment storage key already exists"
            ) from exc

        except OSError as exc:
            raise StorageWriteError(
                "Unable to save attachment"
            ) from exc

        finally:
            if temporary_path is not None:
                try:
                    temporary_path.unlink(missing_ok=True)
                except OSError:
                    pass

    def open(self, *, storage_key: str) -> BinaryIO:
        """Open an attachment for binary reading."""

        target_path = self._resolve_path(storage_key)

        try:
            return target_path.open("rb")

        except FileNotFoundError as exc:
            raise StorageFileNotFoundError(
                "Attachment file was not found"
            ) from exc

        except OSError as exc:
            raise StorageReadError(
                "Unable to read attachment"
            ) from exc

    def delete(self, *, storage_key: str) -> None:
        """Delete an attachment if it exists."""

        target_path = self._resolve_path(storage_key)

        try:
            target_path.unlink(missing_ok=True)

        except OSError as exc:
            raise StorageDeleteError(
                "Unable to delete attachment"
            ) from exc

    def exists(self, *, storage_key: str) -> bool:
        """Check whether an attachment exists."""

        target_path = self._resolve_path(storage_key)

        try:
            return target_path.is_file()

        except OSError as exc:
            raise StorageReadError(
                "Unable to check attachment existence"
            ) from exc