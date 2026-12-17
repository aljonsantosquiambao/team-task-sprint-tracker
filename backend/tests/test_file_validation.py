
from io import BytesIO

import pytest
from PIL import Image
from pypdf import PdfWriter
from pypdf.generic import (
    DictionaryObject,
    NameObject,
    TextStringObject,
)

from app.utils.file_validation import (
    FileValidationError,
    validate_file,
)


def create_image(
    image_format: str = "PNG",
    size: tuple[int, int] = (100, 100),
) -> BytesIO:
    stream = BytesIO()

    image = Image.new(
        "RGB",
        size,
        color="blue",
    )

    image.save(
        stream,
        format=image_format,
    )

    stream.seek(0)

    return stream


def create_pdf(
    pages: int = 1,
    encrypted: bool = False,
    javascript: bool = False,
    embedded_file: bool = False,
) -> BytesIO:
    stream = BytesIO()
    writer = PdfWriter()

    for _ in range(pages):
        writer.add_blank_page(
            width=595,
            height=842,
        )

    if encrypted:
        writer.encrypt("test-password")

    if javascript:
        javascript_action = DictionaryObject(
            {
                NameObject("/S"): NameObject("/JavaScript"),
                NameObject("/JS"): TextStringObject(
                    "app.alert('Test');"
                ),
            }
        )

        writer.root_object[NameObject("/OpenAction")] = (
            javascript_action
        )

    if embedded_file:
        writer.add_attachment(
            "sample.txt",
            b"Sample attachment",
        )

    writer.write(stream)
    stream.seek(0)

    return stream

@pytest.mark.parametrize(
    ("file_name", "content_type", "image_format"),
    [
        ("sample.png", "image/png", "PNG"),
        ("sample.jpg", "image/jpeg", "JPEG"),
        ("sample.jpeg", "image/jpeg", "JPEG"),
        ("sample.webp", "image/webp", "WEBP"),
        ("sample.PNG", "image/png", "PNG"),
    ],
)
def test_valid_image(
    file_name: str,
    content_type: str,
    image_format: str,
) -> None:
    stream = create_image(image_format)

    result = validate_file(
        file=stream,
        file_name=file_name,
        content_type=content_type,
    )

    assert result.file_name == file_name
    assert result.content_type == content_type
    assert result.file_size > 0
    assert stream.tell() == 0


def test_valid_pdf() -> None:
    stream = create_pdf()

    result = validate_file(
        file=stream,
        file_name="report.pdf",
        content_type="application/pdf",
    )

    assert result.extension == ".pdf"
    assert result.content_type == "application/pdf"
    assert result.file_size > 0
    assert stream.tell() == 0


def test_empty_file_rejected() -> None:
    with pytest.raises(
        FileValidationError,
        match="Empty attachments",
    ):
        validate_file(
            file=BytesIO(),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_oversized_file_rejected() -> None:
    with pytest.raises(
        FileValidationError,
        match="maximum file size",
    ):
        validate_file(
            file=BytesIO(b"x" * 1025),
            file_name="sample.pdf",
            content_type="application/pdf",
            max_size=1024,
        )


def test_unsupported_extension_rejected() -> None:
    with pytest.raises(
        FileValidationError,
        match="Unsupported",
    ):
        validate_file(
            file=BytesIO(b"test"),
            file_name="sample.exe",
            content_type="application/octet-stream",
        )


def test_mismatched_content_type_rejected() -> None:
    with pytest.raises(
        FileValidationError,
        match="do not match",
    ):
        validate_file(
            file=create_image(),
            file_name="sample.png",
            content_type="application/pdf",
        )


def test_fake_image_rejected() -> None:
    with pytest.raises(FileValidationError):
        validate_file(
            file=BytesIO(b"Not a real image"),
            file_name="sample.png",
            content_type="image/png",
        )


def test_fake_pdf_rejected() -> None:
    with pytest.raises(
        FileValidationError,
        match="signature",
    ):
        validate_file(
            file=BytesIO(b"Not a real PDF"),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_renamed_image_rejected() -> None:
    with pytest.raises(FileValidationError):
        validate_file(
            file=create_image("JPEG"),
            file_name="sample.png",
            content_type="image/png",
        )


def test_corrupted_image_rejected() -> None:
    stream = create_image("PNG")
    corrupted = stream.getvalue()[:30]

    with pytest.raises(FileValidationError):
        validate_file(
            file=BytesIO(corrupted),
            file_name="sample.png",
            content_type="image/png",
        )


def test_corrupted_pdf_rejected() -> None:
    with pytest.raises(FileValidationError):
        validate_file(
            file=BytesIO(b"%PDF-1.7\nInvalid content\n%%EOF"),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_encrypted_pdf_rejected() -> None:
    with pytest.raises(
        FileValidationError,
        match="Encrypted",
    ):
        validate_file(
            file=create_pdf(encrypted=True),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_pdf_page_limit() -> None:
    with pytest.raises(
        FileValidationError,
        match="page count",
    ):
        validate_file(
            file=create_pdf(pages=101),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_pdf_javascript_rejected() -> None:
    with pytest.raises(FileValidationError):
        validate_file(
            file=create_pdf(javascript=True),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_pdf_embedded_file_rejected() -> None:
    with pytest.raises(FileValidationError):
        validate_file(
            file=create_pdf(embedded_file=True),
            file_name="sample.pdf",
            content_type="application/pdf",
        )


def test_image_dimension_limit() -> None:
    with pytest.raises(
        FileValidationError,
        match="dimensions",
    ):
        validate_file(
            file=create_image(
                size=(10_001, 1),
            ),
            file_name="sample.png",
            content_type="image/png",
        )


@pytest.mark.parametrize(
    "file_name",
    [
        "../sample.pdf",
        "folder/sample.pdf",
        "folder\\sample.pdf",
        "sample\n.pdf",
        "",
        "a" * 256 + ".pdf",
    ],
)
def test_invalid_filename_rejected(
    file_name: str,
) -> None:
    with pytest.raises(FileValidationError):
        validate_file(
            file=create_pdf(),
            file_name=file_name,
            content_type="application/pdf",
        )


def test_stream_reset_after_success() -> None:
    stream = create_pdf()
    stream.seek(10)

    validate_file(
        file=stream,
        file_name="sample.pdf",
        content_type="application/pdf",
    )

    assert stream.tell() == 0


def test_stream_reset_after_failure() -> None:
    stream = BytesIO(b"Invalid PDF content")

    with pytest.raises(FileValidationError):
        validate_file(
            file=stream,
            file_name="sample.pdf",
            content_type="application/pdf",
        )

    assert stream.tell() == 0


def test_animated_image_rejected() -> None:
    stream = BytesIO()

    first = Image.new("RGB", (10, 10), "red")
    second = Image.new("RGB", (10, 10), "blue")

    first.save(
        stream,
        format="WEBP",
        save_all=True,
        append_images=[second],
        duration=100,
        loop=0,
    )

    stream.seek(0)

    with pytest.raises(
        FileValidationError,
        match="Animated",
    ):
        validate_file(
            file=stream,
            file_name="animated.webp",
            content_type="image/webp",
        )
