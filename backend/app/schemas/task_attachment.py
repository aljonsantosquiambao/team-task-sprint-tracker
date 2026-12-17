
from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)


class TaskAttachmentUpdate(BaseModel):
    """Request schema for updating an attachment caption."""

    model_config = ConfigDict(extra="forbid")

    caption: str | None = Field(
        ...,
        max_length=2000,
    )

    @field_validator("caption")
    @classmethod
    def normalize_caption(
        cls,
        value: str | None,
    ) -> str | None:
        if value is None:
            return None

        value = value.strip()

        return value or None


class TaskAttachmentResponse(BaseModel):
    """Public attachment metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    task_id: UUID
    uploaded_by: UUID

    file_name: str

    content_type: Literal[
        "image/png",
        "image/jpeg",
        "image/webp",
        "application/pdf",
    ]

    file_size: int = Field(gt=0)

    caption: str | None = None

    created_at: datetime
    updated_at: datetime


class TaskAttachmentListMeta(BaseModel):
    """Attachment usage and configured limits."""

    total: int = Field(ge=0)
    total_size: int = Field(ge=0)

    max_files: int = Field(gt=0)
    max_file_size: int = Field(gt=0)
    max_total_size: int = Field(gt=0)
    max_caption_length: int = Field(gt=0)


class TaskAttachmentSingleResponse(BaseModel):
    """Standard response for an individual attachment."""

    success: bool = True
    message: str
    data: TaskAttachmentResponse


class TaskAttachmentListResponse(BaseModel):
    """Standard response for an attachment collection."""

    success: bool = True
    message: str
    data: list[TaskAttachmentResponse]
    meta: TaskAttachmentListMeta


class TaskAttachmentDeleteResponse(BaseModel):
    """Standard response after deleting an attachment."""

    success: bool = True
    message: str
    data: None = None
