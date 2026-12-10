from datetime import date, datetime
from typing import Annotated
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.models.accomplishment_report import (
    AccomplishmentReportStatus,
)

AccomplishmentText = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=10000,
    ),
]


class ReportHistoryBase(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    start_date: date
    end_date: date

    position: str | None = Field(
        default=None,
        max_length=150,
    )

    office: str | None = Field(
        default=None,
        max_length=255,
    )

    division: str | None = Field(
        default=None,
        max_length=150,
    )

    approver_name: str | None = Field(
        default=None,
        max_length=150,
    )

    approver_position: str | None = Field(
        default=None,
        max_length=150,
    )

    submitted_date: date | None = None
    approved_date: date | None = None

    accomplishments: list[AccomplishmentText] = Field(
        default_factory=list,
        max_length=500,
    )

    @model_validator(mode="after")
    def validate_dates(self):
        if self.end_date < self.start_date:
            raise ValueError(
                "End date must not be earlier than start date"
            )

        if (
            self.submitted_date
            and self.approved_date
            and self.approved_date < self.submitted_date
        ):
            raise ValueError(
                "Approval date must not be earlier "
                "than submission date"
            )

        return self


class ReportHistoryCreate(ReportHistoryBase):
    user_id: UUID | None = None


class ReportHistoryUpdate(ReportHistoryBase):
    pass


class ReportHistoryItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    description: str
    sort_order: int


class ReportHistoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID

    start_date: date
    end_date: date

    full_name: str
    position: str | None = None
    office: str | None = None
    division: str | None = None

    approver_name: str | None = None
    approver_position: str | None = None

    submitted_date: date | None = None
    approved_date: date | None = None

    status: AccomplishmentReportStatus

    created_at: datetime
    updated_at: datetime
    finalized_at: datetime | None = None

    items: list[ReportHistoryItemResponse] = Field(
        default_factory=list,
    )


class ReportHistorySummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    user_id: UUID

    full_name: str
    start_date: date
    end_date: date

    status: AccomplishmentReportStatus
    total_accomplishments: int

    created_at: datetime
    updated_at: datetime
    finalized_at: datetime | None = None


class ReportHistoryListResponse(BaseModel):
    total: int
    total_drafts: int
    total_finalized: int

    reports: list[ReportHistorySummary]