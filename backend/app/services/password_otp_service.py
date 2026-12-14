import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.auth_token import AuthTokenType
from app.models.email_otp import EmailOtpPurpose
from app.models.user import User
from app.schemas.auth import PasswordOtpChallengeResponse
from app.services.auth_token_service import (
    invalidate_existing_tokens,
)
from app.services.email_otp_service import (
    EmailOtpRateLimitError,
    InvalidEmailOtpError,
    consume_email_otp,
    create_email_otp,
    invalidate_all_user_otps,
)
from app.services.email_service import (
    EmailDeliveryError,
    send_otp_email,
    send_password_changed_email,
)

logger = logging.getLogger(__name__)


class PasswordOtpError(Exception):
    """Raised when password recovery OTP verification fails."""


def build_generic_password_otp_response(
    challenge_id: UUID | None = None,
    expires_at: datetime | None = None,
) -> PasswordOtpChallengeResponse:
    """
    Return a consistent response regardless of whether
    the submitted email belongs to an eligible account.
    """

    return PasswordOtpChallengeResponse(
        challenge_id=challenge_id or uuid4(),
        expires_at=expires_at or (
            datetime.now(UTC)
            + timedelta(
                minutes=settings.OTP_EXPIRE_MINUTES
            )
        ),
        resend_after_seconds=(
            settings.OTP_RESEND_COOLDOWN_SECONDS
        ),
        message=(
            "If an eligible account exists, "
            "a verification code will be requested."
        ),
    )


def request_password_reset_otp(
    db: Session,
    email: str,
) -> PasswordOtpChallengeResponse:
    """
    Generate and send a password recovery OTP.

    Return a generic response to reduce account
    enumeration through the API response.
    """

    try:
        user = db.scalar(
            select(User)
            .where(User.email == email)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

        # Do not disclose whether the account exists.
        if (
            user is None
            or not user.is_active
            or not user.is_email_verified
        ):
            db.rollback()

            return build_generic_password_otp_response()

        recipient = user.email
        full_name = user.full_name

        challenge = create_email_otp(
            db=db,
            user_id=user.id,
            purpose=EmailOtpPurpose.PASSWORD_RESET,
            expected_token_version=user.token_version,
        )

        # Persist the challenge before email delivery.
        db.commit()

    except (
        EmailOtpRateLimitError,
        InvalidEmailOtpError,
    ):
        db.rollback()

        return build_generic_password_otp_response()

    except Exception:
        db.rollback()
        raise

    # Do not hold database locks during email delivery.
    try:
        send_otp_email(
            recipient=recipient,
            full_name=full_name,
            otp=challenge.otp,
            purpose=EmailOtpPurpose.PASSWORD_RESET,
        )

    except EmailDeliveryError:
        logger.warning(
            "Unable to send password recovery OTP."
        )

    return build_generic_password_otp_response(
        challenge_id=challenge.challenge_id,
        expires_at=challenge.expires_at,
    )


def reset_password_with_otp(
    db: Session,
    challenge_id: UUID,
    email: str,
    otp: str,
    new_password: str,
) -> None:
    """
    Reset an account password using a valid single-use
    password recovery OTP.
    """

    try:
        user = db.scalar(
            select(User)
            .where(User.email == email)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

        if (
            user is None
            or not user.is_active
            or not user.is_email_verified
        ):
            raise PasswordOtpError(
                "Invalid or expired verification code."
            )

        consumed_otp = consume_email_otp(
            db=db,
            challenge_id=challenge_id,
            otp=otp,
            purpose=EmailOtpPurpose.PASSWORD_RESET,
            expected_user_id=user.id,
        )

        if consumed_otp is None:
            # Persist failed OTP attempts.
            db.commit()

            raise PasswordOtpError(
                "Invalid or expired verification code."
            )

        # Securely hash the new password.
        user.hashed_password = hash_password(
            new_password
        )

        user.password_changed_at = datetime.now(UTC)

        # Revoke previously issued JWT sessions.
        user.token_version += 1

        # Invalidate outstanding password reset links.
        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.PASSWORD_RESET,
        )

        # Invalidate outstanding email verification links.
        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
        )

        # Invalidate remaining OTP challenges.
        invalidate_all_user_otps(
            db=db,
            user_id=user.id,
        )

        # Preserve the user's login OTP preference.
        # Do not modify is_email_otp_enabled.

        recipient = user.email
        full_name = user.full_name

        # Commit password change and OTP consumption
        # within the same transaction.
        db.commit()

    except Exception:
        db.rollback()
        raise

    # Notify the account owner after a successful reset.
    try:
        send_password_changed_email(
            recipient=recipient,
            full_name=full_name,
        )

    except EmailDeliveryError:
        logger.warning(
            "Unable to send password change notification."
        )