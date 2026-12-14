from __future__ import annotations

import enum
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

if TYPE_CHECKING:
    from app.models.user import User


class EmailOtpPurpose(str, enum.Enum):
    EMAIL_VERIFICATION = "EMAIL_VERIFICATION"
    LOGIN = "LOGIN"
    PASSWORD_RESET = "PASSWORD_RESET"
    OTP_ENABLE = "OTP_ENABLE"
    OTP_DISABLE = "OTP_DISABLE"


class EmailOtp(Base):
    __tablename__ = "email_otps"

    __table_args__ = (
        Index(
            "ix_email_otps_user_purpose_created",
            "user_id",
            "purpose",
            "created_at",
        ),
        CheckConstraint(
            "attempt_count >= 0",
            name="ck_email_otps_attempt_count",
        ),
        CheckConstraint(
            "token_version >= 0",
            name="ck_email_otps_token_version",
        ),
    )

    # Unique OTP challenge identifier
    id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True,
        default=uuid.uuid4,
    )

    # Associated user
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    # OTP authentication purpose
    purpose: Mapped[EmailOtpPurpose] = mapped_column(
        Enum(
            EmailOtpPurpose,
            name="email_otp_purpose",
        ),
        nullable=False,
    )

    # Store only the secure HMAC digest
    otp_hash: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
    )

    # Number of failed verification attempts
    attempt_count: Mapped[int] = mapped_column(
        Integer,
        default=0,
        nullable=False,
    )

    # Authentication version at challenge creation
    token_version: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    # OTP expiration timestamp
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        index=True,
    )

    # Successful OTP consumption timestamp
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # Revoked or replaced OTP timestamp
    invalidated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    # OTP creation timestamp
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )

    # User relationship
    user: Mapped[User] = relationship(
        back_populates="email_otps",
    )