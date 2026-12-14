from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.otp_security import (
    generate_otp,
    hash_otp,
    verify_otp_hash,
)
from app.models.email_otp import EmailOtp, EmailOtpPurpose
from app.models.user import User


class EmailOtpError(Exception):
    """Base exception for email OTP operations."""


class InvalidEmailOtpError(EmailOtpError):
    """Raised when an OTP challenge cannot be issued."""


class EmailOtpRateLimitError(EmailOtpError):
    """Raised when OTP request limits are exceeded."""


@dataclass(frozen=True)
class EmailOtpChallenge:
    challenge_id: UUID
    user_id: UUID
    purpose: EmailOtpPurpose
    expires_at: datetime
    otp: str = field(repr=False)


def lock_user(
    db: Session,
    user_id: UUID,
) -> User | None:
    """Lock the account to serialize OTP operations."""

    return db.scalar(
        select(User)
        .where(User.id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def is_otp_purpose_allowed(
    user: User,
    purpose: EmailOtpPurpose,
) -> bool:
    """Determine whether the user is eligible for the OTP purpose."""

    if not user.is_active:
        return False

    if purpose == EmailOtpPurpose.EMAIL_VERIFICATION:
        return not user.is_email_verified

    if purpose == EmailOtpPurpose.LOGIN:
        return (
            user.is_email_verified
            and user.is_email_otp_enabled
        )

    if purpose == EmailOtpPurpose.PASSWORD_RESET:
        return user.is_email_verified

    if purpose == EmailOtpPurpose.OTP_ENABLE:
        return (
            user.is_email_verified
            and not user.is_email_otp_enabled
        )

    if purpose == EmailOtpPurpose.OTP_DISABLE:
        return (
            user.is_email_verified
            and user.is_email_otp_enabled
        )

    return False


def get_hourly_request_count(
    db: Session,
    user_id: UUID,
    now: datetime,
) -> int:
    """Count OTP requests across all purposes in the last hour."""

    window_start = now - timedelta(hours=1)

    count = db.scalar(
        select(func.count(EmailOtp.id)).where(
            EmailOtp.user_id == user_id,
            EmailOtp.created_at >= window_start,
        )
    )

    return int(count or 0)


def get_hourly_failed_attempt_count(
    db: Session,
    user_id: UUID,
    now: datetime,
) -> int:
    """Count failed attempts across recent OTP challenges."""

    window_start = now - timedelta(hours=1)

    count = db.scalar(
        select(
            func.coalesce(
                func.sum(EmailOtp.attempt_count),
                0,
            )
        ).where(
            EmailOtp.user_id == user_id,
            EmailOtp.created_at >= window_start,
        )
    )

    return int(count or 0)


def invalidate_existing_otps(
    db: Session,
    user_id: UUID,
    purpose: EmailOtpPurpose,
) -> None:
    """Invalidate unused OTP challenges for a specific purpose."""

    statement = (
        update(EmailOtp)
        .where(
            EmailOtp.user_id == user_id,
            EmailOtp.purpose == purpose,
            EmailOtp.used_at.is_(None),
            EmailOtp.invalidated_at.is_(None),
        )
        .values(
            invalidated_at=datetime.now(UTC),
        )
    )

    db.execute(statement)


def invalidate_all_user_otps(
    db: Session,
    user_id: UUID,
) -> None:
    """Invalidate all unused OTP challenges for an account."""

    statement = (
        update(EmailOtp)
        .where(
            EmailOtp.user_id == user_id,
            EmailOtp.used_at.is_(None),
            EmailOtp.invalidated_at.is_(None),
        )
        .values(
            invalidated_at=datetime.now(UTC),
        )
    )

    db.execute(statement)


def create_email_otp(
    db: Session,
    user_id: UUID,
    purpose: EmailOtpPurpose,
    expected_token_version: int,
) -> EmailOtpChallenge:
    """
    Create a secure OTP challenge.

    The caller must establish authorization before calling
    this function and commit the transaction before delivery.
    """

    user = lock_user(
        db=db,
        user_id=user_id,
    )

    if user is None:
        raise InvalidEmailOtpError(
            "Unable to create OTP challenge."
        )

    if user.token_version != expected_token_version:
        raise InvalidEmailOtpError(
            "Unable to create OTP challenge."
        )

    if not is_otp_purpose_allowed(user, purpose):
        raise InvalidEmailOtpError(
            "Unable to create OTP challenge."
        )

    now = datetime.now(UTC)

    # Enforce an account-wide hourly request limit.
    hourly_count = get_hourly_request_count(
        db=db,
        user_id=user_id,
        now=now,
    )

    if hourly_count >= settings.OTP_MAX_REQUESTS_PER_HOUR:
        raise EmailOtpRateLimitError(
            "Too many OTP requests. Please try again later."
        )

    # Prevent resend requests from resetting failed attempts.
    failed_attempts = get_hourly_failed_attempt_count(
        db=db,
        user_id=user_id,
        now=now,
    )

    if failed_attempts >= settings.OTP_MAX_ATTEMPTS:
        raise EmailOtpRateLimitError(
            "Too many verification attempts. Try again later."
        )

    # Enforce a purpose-specific resend cooldown.
    latest_created_at = db.scalar(
        select(EmailOtp.created_at)
        .where(
            EmailOtp.user_id == user_id,
            EmailOtp.purpose == purpose,
        )
        .order_by(EmailOtp.created_at.desc())
        .limit(1)
    )

    if latest_created_at is not None:
        next_request_at = latest_created_at + timedelta(
            seconds=settings.OTP_RESEND_COOLDOWN_SECONDS,
        )

        if now < next_request_at:
            raise EmailOtpRateLimitError(
                "Please wait before requesting another OTP."
            )

    # Invalidate previous challenges of the same purpose.
    invalidate_existing_otps(
        db=db,
        user_id=user_id,
        purpose=purpose,
    )

    challenge_id = uuid4()
    raw_otp = generate_otp()

    expires_at = now + timedelta(
        minutes=settings.OTP_EXPIRE_MINUTES,
    )

    otp_digest = hash_otp(
        otp=raw_otp,
        challenge_id=challenge_id,
        user_id=user_id,
        purpose=purpose,
    )

    email_otp = EmailOtp(
        id=challenge_id,
        user_id=user_id,
        purpose=purpose,
        otp_hash=otp_digest,
        attempt_count=0,
        token_version=user.token_version,
        expires_at=expires_at,
        created_at=now,
    )

    db.add(email_otp)
    db.flush()

    return EmailOtpChallenge(
        challenge_id=challenge_id,
        user_id=user_id,
        purpose=purpose,
        expires_at=expires_at,
        otp=raw_otp,
    )


def consume_email_otp(
    db: Session,
    challenge_id: UUID,
    otp: str,
    purpose: EmailOtpPurpose,
    expected_user_id: UUID,
) -> EmailOtp | None:
    """
    Validate and consume an OTP challenge.

    Returns the consumed challenge on success.
    Returns None on verification failure.

    The caller must commit failed attempts before returning
    an authentication error.

    On success, the caller must complete the intended account
    operation in the same transaction before committing.
    """

    # Always lock the account before locking the challenge.
    user = lock_user(
        db=db,
        user_id=expected_user_id,
    )

    if user is None:
        return None

    if not is_otp_purpose_allowed(user, purpose):
        return None

    email_otp = db.scalar(
        select(EmailOtp)
        .where(
            EmailOtp.id == challenge_id,
            EmailOtp.user_id == expected_user_id,
            EmailOtp.purpose == purpose,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    if email_otp is None:
        return None

    now = datetime.now(UTC)

    # Reject previously consumed or invalidated challenges.
    if email_otp.used_at is not None:
        return None

    if email_otp.invalidated_at is not None:
        return None

    # Reject expired challenges.
    if email_otp.expires_at <= now:
        email_otp.invalidated_at = now
        db.flush()
        return None

    # Reject challenges created before a security change.
    if email_otp.token_version != user.token_version:
        email_otp.invalidated_at = now
        db.flush()
        return None

    # Enforce the individual challenge attempt limit.
    if email_otp.attempt_count >= settings.OTP_MAX_ATTEMPTS:
        email_otp.invalidated_at = now
        db.flush()
        return None

    # Enforce the account-wide failed attempt limit.
    failed_attempts = get_hourly_failed_attempt_count(
        db=db,
        user_id=user.id,
        now=now,
    )

    if failed_attempts >= settings.OTP_MAX_ATTEMPTS:
        email_otp.invalidated_at = now
        db.flush()
        return None

    # Compare the submitted OTP with its stored HMAC digest.
    is_valid = verify_otp_hash(
        otp=otp,
        stored_hash=email_otp.otp_hash,
        challenge_id=email_otp.id,
        user_id=email_otp.user_id,
        purpose=email_otp.purpose,
    )

    if not is_valid:
        email_otp.attempt_count += 1

        if (
            email_otp.attempt_count >= settings.OTP_MAX_ATTEMPTS
            or failed_attempts + 1 >= settings.OTP_MAX_ATTEMPTS
        ):
            email_otp.invalidated_at = now

        db.flush()

        return None

    # Mark the OTP as consumed to prevent replay.
    email_otp.used_at = now

    db.flush()

    return email_otp