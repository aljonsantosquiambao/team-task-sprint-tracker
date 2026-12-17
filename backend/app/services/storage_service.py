from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import BinaryIO, Literal

StorageProvider = Literal["local", "r2"]


class StorageError(Exception):
    """Base exception for attachment storage operations."""


class StorageConfigurationError(StorageError):
    """Raised when the storage configuration is invalid."""


class StorageDisabledError(StorageError):
    """Raised when attachment storage is disabled."""


class StorageInvalidKeyError(StorageError):
    """Raised when a storage key is invalid or unsafe."""


class StorageFileNotFoundError(StorageError):
    """Raised when a stored file cannot be found."""


class StorageFileAlreadyExistsError(StorageError):
    """Raised when a storage key already exists."""


class StorageFileTooLargeError(StorageError):
    """Raised when a file exceeds the configured size limit."""


class StorageEmptyFileError(StorageError):
    """Raised when an uploaded file is empty."""


class StorageWriteError(StorageError):
    """Raised when a file cannot be saved."""


class StorageReadError(StorageError):
    """Raised when a stored file cannot be read."""


class StorageDeleteError(StorageError):
    """Raised when a stored file cannot be deleted."""


@dataclass(frozen=True, slots=True)
class StoredFile:
    """Metadata returned after successfully storing a file."""

    storage_key: str
    storage_provider: StorageProvider
    file_size: int
    content_type: str


class StorageService(ABC):
    """Common interface for attachment storage providers."""

    @property
    @abstractmethod
    def provider(self) -> StorageProvider:
        """Return the storage provider identifier."""
        raise NotImplementedError

    @abstractmethod
    def save(
        self,
        *,
        storage_key: str,
        file: BinaryIO,
        content_type: str,
        max_size: int,
    ) -> StoredFile:
        """
        Save a binary file without overwriting existing files.

        Implementations must enforce the maximum file size,
        reject empty files, and clean up incomplete writes.
        """
        raise NotImplementedError

    @abstractmethod
    def open(self, *, storage_key: str) -> BinaryIO:
        """
        Open a stored file for binary reading.

        The caller is responsible for closing the returned stream.
        """
        raise NotImplementedError

    @abstractmethod
    def delete(self, *, storage_key: str) -> None:
        """
        Delete a stored file.

        Deleting a nonexistent file should be treated as successful.
        """
        raise NotImplementedError

    @abstractmethod
    def exists(self, *, storage_key: str) -> bool:
        """Check whether a stored file exists."""
        raise NotImplementedError