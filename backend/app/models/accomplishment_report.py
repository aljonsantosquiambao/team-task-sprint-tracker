from __future__ import annotations

import enum
import uuid
from datetime import UTC, date, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.user import User


class AccomplishmentReportStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    FINALIZED = "FINALIZED"


class AccomplishmentReport(Base):
    __tablename__ = "accomplishment_reports"

    __table_args__ = (
        CheckConstraint(
            "end_date >= start_date",
            name="ck_accomplishment_reports_date_range",
        ),
        Index(
            "ix_accomplishment_reports_user_period",
            "user_id",
            "start_date",
            "end_date",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    start_date: Mapped[date] = mapped_column(
        Date,
        nullable=False,
    )

    end_date: Mapped[date] = mapped_column(
        Date,
        nullable=False,
    )

    # Employee information snapshot
    full_name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
    )

    position: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    office: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    division: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    # Report signatory information
    approver_name: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    approver_position: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    submitted_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True,
    )

    approved_date: Mapped[date | None] = mapped_column(
        Date,
        nullable=True,
    )

    status: Mapped[AccomplishmentReportStatus] = mapped_column(
        Enum(
            AccomplishmentReportStatus,
            name="accomplishment_report_status",
        ),
        default=AccomplishmentReportStatus.DRAFT,
        nullable=False,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        onupdate=lambda: datetime.now(UTC),
        nullable=False,
    )

    finalized_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Relationships
    user: Mapped[User] = relationship(
        back_populates="accomplishment_reports",
    )

    items: Mapped[list[AccomplishmentReportItem]] = relationship(
        back_populates="report",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="AccomplishmentReportItem.sort_order",
    )


class AccomplishmentReportItem(Base):
    __tablename__ = "accomplishment_report_items"

    __table_args__ = (
        UniqueConstraint(
            "report_id",
            "sort_order",
            name="uq_accomplishment_report_items_order",
        ),
        CheckConstraint(
            "sort_order >= 0",
            name="ck_accomplishment_report_items_sort_order",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    report_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey(
            "accomplishment_reports.id",
            ondelete="CASCADE",
        ),
        nullable=False,
        index=True,
    )

    description: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    sort_order: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    report: Mapped[AccomplishmentReport] = relationship(
        back_populates="items",
    )