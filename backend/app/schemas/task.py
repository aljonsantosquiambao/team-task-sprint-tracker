from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.models.task import TaskPriority, TaskStatus

DescriptionText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=10000,
    ),
]


class TaskCreate(BaseModel):
    title: str = Field(
        min_length=3,
        max_length=200,
    )

    description: str | None = None

    descriptions: list[DescriptionText] | None = Field(
        default=None,
        max_length=100,
    )

    status: TaskStatus = TaskStatus.TODO
    priority: TaskPriority = TaskPriority.MEDIUM
    due_date: datetime | None = None
    assignee_id: UUID | None = None

    @model_validator(mode="after")
    def validate_description_fields(self):
        if "descriptions" in self.model_fields_set:
            if self.descriptions is None:
                raise ValueError(
                    "descriptions cannot be null; use an empty list"
                )

            if "description" in self.model_fields_set:
                raise ValueError(
                    "Provide either description or descriptions, not both"
                )

        return self


class TaskUpdate(BaseModel):
    title: str | None = Field(
        default=None,
        min_length=3,
        max_length=200,
    )

    description: str | None = None

    descriptions: list[DescriptionText] | None = Field(
        default=None,
        max_length=100,
    )

    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    due_date: datetime | None = None
    assignee_id: UUID | None = None

    @model_validator(mode="after")
    def validate_description_fields(self):
        if "descriptions" in self.model_fields_set:
            if self.descriptions is None:
                raise ValueError(
                    "descriptions cannot be null; use an empty list"
                )

            if "description" in self.model_fields_set:
                raise ValueError(
                    "Provide either description or descriptions, not both"
                )

        return self


class TaskResponse(BaseModel):
    id: UUID
    title: str
    description: str | None

    descriptions: list[str] = Field(
        default_factory=list,
    )

    status: TaskStatus
    priority: TaskPriority
    due_date: datetime | None
    completed_at: datetime | None = None
    assignee_id: UUID | None
    created_by: UUID
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("descriptions", mode="before")
    @classmethod
    def serialize_descriptions(cls, value: Any) -> list[str]:
        if value is None:
            return []

        return [
            item if isinstance(item, str) else item.description
            for item in value
        ]
