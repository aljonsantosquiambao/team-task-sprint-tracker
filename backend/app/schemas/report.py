from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, Field, model_validator


class AccomplishmentReportRequest(BaseModel):
    start_date: date
    end_date: date
    user_id: UUID | None = None

    @model_validator(mode="after")
    def validate_date_range(self):
        if self.end_date < self.start_date:
            raise ValueError(
                "End date must not be earlier than start date"
            )
        return self


class AccomplishmentItem(BaseModel):
    task_id: UUID
    title: str
    description: str | None = None
    descriptions: list[str] = Field(default_factory=list)
    completed_at: datetime


class AccomplishmentReportResponse(BaseModel):
    user_id: UUID
    full_name: str
    position: str | None = None
    office: str | None = None
    division: str | None = None
    default_approver_name: str | None = None
    default_approver_position: str | None = None
    start_date: date
    end_date: date
    total_accomplishments: int
    accomplishments: list[AccomplishmentItem]


class AccomplishmentReportExportRequest(
    AccomplishmentReportRequest
):
    full_name: str = Field(
        min_length=2,
        max_length=150,
    )
    position: str = Field(
        min_length=1,
        max_length=150,
    )
    office: str = Field(
        min_length=1,
        max_length=255,
    )

    accomplishments: list[str] = Field(
        min_length=1,
        max_length=500,
    )

    submitted_date: date | None = None

    approver_name: str | None = Field(
        default=None,
        max_length=150,
    )

    approver_position: str | None = Field(
        default=None,
        max_length=150,
    )

    approved_date: date | None = None
