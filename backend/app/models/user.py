from __future__ import annotations

import enum
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, DateTime, Enum, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.accomplishment_report import AccomplishmentReport
    from app.models.auth_token import AuthToken
    from app.models.email_otp import EmailOtp
    from app.models.task import Task
    from app.models.task_attachment import TaskAttachment


class UserRole(str, enum.Enum):
    ADMIN = "ADMIN"
    MEMBER = "MEMBER"


class User(Base):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    full_name: Mapped[str] = mapped_column(
        String(150),
        nullable=False,
    )

    # Employee position
    position: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    # Employee office
    office: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    # Employee division or unit
    division: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    # Default accomplishment report approver
    default_approver_name: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    # Default accomplishment report approver position
    default_approver_position: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        index=True,
        nullable=False,
    )

    hashed_password: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    # Email verification
    is_email_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )

    email_verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Optional email OTP authentication during login
    is_email_otp_enabled: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        nullable=False,
    )

    # Email OTP authentication challenges
    email_otps: Mapped[list[EmailOtp]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    # Password security
    password_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Authentication session version
    token_version: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole, name="user_role"),
        default=UserRole.MEMBER,
        nullable=False,
    )

    is_active: Mapped[bool] = mapped_column(
        default=True,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    created_tasks: Mapped[list[Task]] = relationship(
        back_populates="creator",
        foreign_keys="Task.created_by",
    )

    assigned_tasks: Mapped[list[Task]] = relationship(
        back_populates="assignee",
        foreign_keys="Task.assignee_id",
    )

    accomplishment_reports: Mapped[list[AccomplishmentReport]] = relationship(
        back_populates="user",
        passive_deletes="all",
    )

    # Email verification and password reset tokens
    auth_tokens: Mapped[list[AuthToken]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    uploaded_attachments: Mapped[list[TaskAttachment]] = relationship(
        back_populates="uploader",
        foreign_keys="TaskAttachment.uploaded_by",
        passive_deletes="all",
    )