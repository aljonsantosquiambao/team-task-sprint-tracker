
import warnings
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from typing import BinaryIO

from PIL import Image, UnidentifiedImageError
from pypdf import PdfReader


class FileValidationError(ValueError):
    """Raised when an attachment fails content validation."""


@dataclass(frozen=True, slots=True)
class ValidatedFile:
    file_name: str
    content_type: str
    file_size: int
    extension: str


ALLOWED_FILE_TYPES = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".pdf": "application/pdf",
}

IMAGE_FORMATS = {
    "image/png": "PNG",
    "image/jpeg": "JPEG",
    "image/webp": "WEBP",
}

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_IMAGE_WIDTH = 10_000
MAX_IMAGE_HEIGHT = 10_000
MAX_IMAGE_PIXELS = 25_000_000
MAX_PDF_PAGES = 100


def _validate_image(
    data: bytes,
    content_type: str,
) -> None:
    """Validate image format, dimensions, and integrity."""

    expected_format = IMAGE_FORMATS[content_type]

    try:
        with warnings.catch_warnings():
            warnings.simplefilter(
                "error",
                Image.DecompressionBombWarning,
            )

            with Image.open(
                BytesIO(data),
                formats=[expected_format],
            ) as image:

                if image.format != expected_format:
                    raise FileValidationError(
                        "Image content does not match the declared file type"
                    )

                width, height = image.size

                if width <= 0 or height <= 0:
                    raise FileValidationError(
                        "Invalid image dimensions"
                    )

                if (
                    width > MAX_IMAGE_WIDTH
                    or height > MAX_IMAGE_HEIGHT
                ):
                    raise FileValidationError(
                        "Image dimensions exceed the allowed limit"
                    )

                if width * height > MAX_IMAGE_PIXELS:
                    raise FileValidationError(
                        "Image pixel count exceeds the allowed limit"
                    )

                if getattr(image, "n_frames", 1) > 1:
                    raise FileValidationError(
                        "Animated images are not allowed"
                    )

                image.verify()

            # Reopen and decode the image to detect additional corruption.
            with Image.open(
                BytesIO(data),
                formats=[expected_format],
            ) as image:
                image.load()

    except FileValidationError:
        raise

    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        raise FileValidationError(
            "Image exceeds safe processing limits"
        ) from exc

    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
    ) as exc:
        raise FileValidationError(
            "Invalid or corrupted image file"
        ) from exc


def _validate_pdf(data: bytes) -> None:
    """Perform basic PDF structure and feature validation."""

    if not data.startswith(b"%PDF-"):
        raise FileValidationError(
            "Invalid PDF file signature"
        )

    if not data.rstrip().endswith(b"%%EOF"):
        raise FileValidationError(
            "Invalid PDF end-of-file marker"
        )

    try:
        reader = PdfReader(
            BytesIO(data),
            strict=True,
        )

        if reader.is_encrypted:
            raise FileValidationError(
                "Encrypted PDF files are not allowed"
            )

        root = reader.trailer["/Root"].get_object()

        # Reject common document-level active content.
        if "/OpenAction" in root or "/AA" in root:
            raise FileValidationError(
                "PDF document actions are not allowed"
            )

        if "/AcroForm" in root:
            raise FileValidationError(
                "Interactive PDF forms are not allowed"
            )

        names = root.get("/Names")

        if names is not None:
            names = names.get_object()

            if "/JavaScript" in names:
                raise FileValidationError(
                    "PDF JavaScript is not allowed"
                )

            if "/EmbeddedFiles" in names:
                raise FileValidationError(
                    "Embedded PDF attachments are not allowed"
                )

        if "/AF" in root:
            raise FileValidationError(
                "Associated PDF files are not allowed"
            )

        page_count = len(reader.pages)

        if page_count == 0:
            raise FileValidationError(
                "PDF must contain at least one page"
            )

        if page_count > MAX_PDF_PAGES:
            raise FileValidationError(
                "PDF exceeds the maximum allowed page count"
            )

        for page in reader.pages:
            if "/AA" in page:
                raise FileValidationError(
                    "PDF page actions are not allowed"
                )

            if "/AF" in page:
                raise FileValidationError(
                    "Associated PDF files are not allowed"
                )

            # Conservative policy: reject page annotations.
            # This includes links, comments, and file attachments.
            if "/Annots" in page:
                raise FileValidationError(
                    "PDF annotations are not allowed"
                )

    except FileValidationError:
        raise

    except Exception as exc:
        raise FileValidationError(
            "Invalid or corrupted PDF file"
        ) from exc


def validate_file(
    *,
    file: BinaryIO,
    file_name: str,
    content_type: str,
    max_size: int = MAX_FILE_SIZE,
) -> ValidatedFile:
    """Validate an attachment before permanent storage."""

    if max_size <= 0 or max_size > MAX_FILE_SIZE:
        raise FileValidationError(
            "Invalid maximum file size configuration"
        )

    if not file_name or not file_name.strip():
        raise FileValidationError(
            "Attachment filename is required"
        )

    if len(file_name) > 255:
        raise FileValidationError(
            "Attachment filename is too long"
        )

    if (
        "/" in file_name
        or "\\" in file_name
        or any(ord(char) < 32 for char in file_name)
        or "\x7f" in file_name
    ):
        raise FileValidationError(
            "Invalid attachment filename"
        )

    extension = Path(file_name).suffix.lower()
    normalized_content_type = content_type.strip().lower()

    expected_content_type = ALLOWED_FILE_TYPES.get(extension)

    if expected_content_type is None:
        raise FileValidationError(
            "Unsupported attachment file extension"
        )

    if normalized_content_type != expected_content_type:
        raise FileValidationError(
            "File extension and content type do not match"
        )

    try:
        file.seek(0)

        # Read one additional byte to detect oversized files.
        data = file.read(max_size + 1)

        file_size = len(data)

        if file_size == 0:
            raise FileValidationError(
                "Empty attachments are not allowed"
            )

        if file_size > max_size:
            raise FileValidationError(
                "Attachment exceeds the maximum file size"
            )

        if normalized_content_type in IMAGE_FORMATS:
            _validate_image(
                data,
                normalized_content_type,
            )

        elif normalized_content_type == "application/pdf":
            _validate_pdf(data)

        return ValidatedFile(
            file_name=file_name,
            content_type=normalized_content_type,
            file_size=file_size,
            extension=extension,
        )

    finally:
        # Reset the stream so the storage service can read it.
        file.seek(0)
