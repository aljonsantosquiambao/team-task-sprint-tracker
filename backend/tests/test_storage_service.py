from io import BytesIO
from pathlib import Path
from uuid import uuid4

import pytest

from app.services.local_storage_service import LocalStorageService
from app.services.storage_service import (
    StorageConfigurationError,
    StorageEmptyFileError,
    StorageFileAlreadyExistsError,
    StorageFileNotFoundError,
    StorageFileTooLargeError,
    StorageInvalidKeyError,
    StorageWriteError,
)
from app.utils.storage_key import generate_storage_key


@pytest.fixture
def storage(tmp_path: Path) -> LocalStorageService:
    return LocalStorageService(tmp_path / "attachments")


@pytest.fixture
def storage_key() -> str:
    return generate_storage_key(
        task_id=uuid4(),
        attachment_id=uuid4(),
        file_name="test.pdf",
        content_type="application/pdf",
    )


class FailingStream(BytesIO):
    """Simulate an interrupted file upload."""

    def __init__(self) -> None:
        super().__init__(b"Partial attachment content")
        self.read_count = 0

    def read(self, size: int = -1) -> bytes:
        self.read_count += 1

        if self.read_count > 1:
            raise OSError("Simulated upload failure")

        return super().read(size)


def assert_no_residual_files(
    storage: LocalStorageService,
) -> None:
    remaining_files = [
        path
        for path in storage.root_path.rglob("*")
        if path.is_file() or path.is_symlink()
    ]

    assert not remaining_files


def test_local_storage_initialization(
    storage: LocalStorageService,
) -> None:
    assert storage.provider == "local"
    assert storage.root_path.is_dir()


def test_save_file(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    content = b"TaskFlow attachment test"

    result = storage.save(
        storage_key=storage_key,
        file=BytesIO(content),
        content_type="application/pdf",
        max_size=1024,
    )

    assert result.storage_key == storage_key
    assert result.storage_provider == "local"
    assert result.file_size == len(content)
    assert result.content_type == "application/pdf"

    physical_path = storage.root_path / storage_key

    assert physical_path.is_file()
    assert physical_path.read_bytes() == content

    assert not list(
        storage.root_path.rglob(".upload-*.tmp")
    )


def test_retrieve_file(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    content = b"Original attachment content"

    storage.save(
        storage_key=storage_key,
        file=BytesIO(content),
        content_type="application/pdf",
        max_size=1024,
    )

    with storage.open(storage_key=storage_key) as stream:
        assert stream.read() == content

    assert stream.closed


def test_file_exists(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    assert not storage.exists(storage_key=storage_key)

    storage.save(
        storage_key=storage_key,
        file=BytesIO(b"Test content"),
        content_type="application/pdf",
        max_size=1024,
    )

    assert storage.exists(storage_key=storage_key)


def test_delete_file(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    storage.save(
        storage_key=storage_key,
        file=BytesIO(b"Test content"),
        content_type="application/pdf",
        max_size=1024,
    )

    storage.delete(storage_key=storage_key)

    assert not storage.exists(storage_key=storage_key)
    assert_no_residual_files(storage)


def test_repeated_deletion(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    storage.delete(storage_key=storage_key)
    storage.delete(storage_key=storage_key)

    assert not storage.exists(storage_key=storage_key)


def test_missing_file_rejected(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    with (
        pytest.raises(StorageFileNotFoundError),
        storage.open(storage_key=storage_key),
    ):
        pytest.fail("Missing file was opened")


def test_empty_file_rejected(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    with pytest.raises(StorageEmptyFileError):
        storage.save(
            storage_key=storage_key,
            file=BytesIO(b""),
            content_type="application/pdf",
            max_size=1024,
        )

    assert_no_residual_files(storage)


def test_oversized_file_rejected(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    with pytest.raises(StorageFileTooLargeError):
        storage.save(
            storage_key=storage_key,
            file=BytesIO(b"x" * 1025),
            content_type="application/pdf",
            max_size=1024,
        )

    assert_no_residual_files(storage)


def test_exact_maximum_file_size(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    result = storage.save(
        storage_key=storage_key,
        file=BytesIO(b"x" * 1024),
        content_type="application/pdf",
        max_size=1024,
    )

    assert result.file_size == 1024


def test_duplicate_key_rejected(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    original_content = b"Original content"

    storage.save(
        storage_key=storage_key,
        file=BytesIO(original_content),
        content_type="application/pdf",
        max_size=1024,
    )

    with pytest.raises(StorageFileAlreadyExistsError):
        storage.save(
            storage_key=storage_key,
            file=BytesIO(b"Replacement content"),
            content_type="application/pdf",
            max_size=1024,
        )

    with storage.open(storage_key=storage_key) as stream:
        assert stream.read() == original_content


@pytest.mark.parametrize(
    "invalid_key",
    [
        "",
        "../outside.pdf",
        "../../outside.pdf",
        "/tmp/outside.pdf",
        "tasks/../outside.pdf",
        "tasks/invalid-id/file.pdf",
        "tasks\\outside.pdf",
        "sample.exe",
        "x" * 501,
    ],
)
def test_invalid_storage_key_rejected(
    storage: LocalStorageService,
    invalid_key: str,
) -> None:
    with pytest.raises(StorageInvalidKeyError):
        storage.exists(storage_key=invalid_key)

    with pytest.raises(StorageInvalidKeyError):
        storage.open(storage_key=invalid_key)

    with pytest.raises(StorageInvalidKeyError):
        storage.delete(storage_key=invalid_key)

    with pytest.raises(StorageInvalidKeyError):
        storage.save(
            storage_key=invalid_key,
            file=BytesIO(b"Test content"),
            content_type="application/pdf",
            max_size=1024,
        )


@pytest.mark.parametrize("max_size", [0, -1])
def test_invalid_size_limit(
    storage: LocalStorageService,
    storage_key: str,
    max_size: int,
) -> None:
    with pytest.raises(StorageConfigurationError):
        storage.save(
            storage_key=storage_key,
            file=BytesIO(b"Test content"),
            content_type="application/pdf",
            max_size=max_size,
        )

    assert_no_residual_files(storage)


def test_interrupted_upload_cleanup(
    storage: LocalStorageService,
    storage_key: str,
) -> None:
    with pytest.raises(StorageWriteError):
        storage.save(
            storage_key=storage_key,
            file=FailingStream(),
            content_type="application/pdf",
            max_size=1024,
        )

    assert_no_residual_files(storage)


def test_symbolic_link_rejected(
    storage: LocalStorageService,
    storage_key: str,
    tmp_path: Path,
) -> None:
    protected_file = tmp_path / "protected.pdf"
    protected_file.write_bytes(b"Protected content")

    target_path = storage.root_path / storage_key

    target_path.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    target_path.symlink_to(protected_file)

    with pytest.raises(StorageInvalidKeyError):
        storage.delete(storage_key=storage_key)

    with pytest.raises(StorageInvalidKeyError):
        storage.open(storage_key=storage_key)

    assert protected_file.read_bytes() == b"Protected content"


@pytest.mark.parametrize(
    ("file_name", "content_type", "extension"),
    [
        ("report.pdf", "application/pdf", ".pdf"),
        ("report.PDF", "application/pdf", ".pdf"),
        ("image.png", "image/png", ".png"),
        ("image.jpg", "image/jpeg", ".jpg"),
        ("image.jpeg", "image/jpeg", ".jpeg"),
        ("image.webp", "image/webp", ".webp"),
    ],
)
def test_generate_storage_key(
    file_name: str,
    content_type: str,
    extension: str,
) -> None:
    task_id = uuid4()
    attachment_id = uuid4()

    key = generate_storage_key(
        task_id=task_id,
        attachment_id=attachment_id,
        file_name=file_name,
        content_type=content_type,
    )

    assert key == f"tasks/{task_id}/{attachment_id}{extension}"

    assert LocalStorageService.KEY_PATTERN.fullmatch(key)


@pytest.mark.parametrize(
    ("file_name", "content_type"),
    [
        ("", "application/pdf"),
        ("sample.exe", "application/pdf"),
        ("sample.pdf", "image/png"),
        ("sample.svg", "image/svg+xml"),
        ("../sample.pdf", "application/pdf"),
        ("folder\\sample.pdf", "application/pdf"),
        ("sample\n.pdf", "application/pdf"),
        ("a" * 256 + ".pdf", "application/pdf"),
        ("sample.pdf", "application/octet-stream"),
    ],
)
def test_invalid_filename_rejected(
    file_name: str,
    content_type: str,
) -> None:
    with pytest.raises(StorageInvalidKeyError):
        generate_storage_key(
            task_id=uuid4(),
            attachment_id=uuid4(),
            file_name=file_name,
            content_type=content_type,
        )