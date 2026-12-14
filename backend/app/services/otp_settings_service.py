import logging
from uuid import UUID

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import verify_password
from app.models.auth_token import AuthTokenType
from app.models.email_otp import EmailOtpPurpose
from app.models.user import User
from app.schemas.auth import OtpChallengeResponse
from app.services.auth_token_service import (
    invalidate_existing_tokens,
)
from app.services.email_otp_service import (
    consume_email_otp,
    create_email_otp,
    invalidate_all_user_otps,
    lock_user,
)
from app.services.email_service import send_otp_email

logger = logging.getLogger(__name__)


class OtpSettingsError(Exception):
    """Raised when an OTP settings change cannot be completed."""


def get_settings_otp_purpose(
    enabled: bool,
) -> EmailOtpPurpose:
    """Return the OTP purpose for the requested settings change."""

    if enabled:
        return EmailOtpPurpose.OTP_ENABLE

    return EmailOtpPurpose.OTP_DISABLE


def validate_otp_settings_account(
    db: Session,
    user_id: UUID,
    enabled: bool,
    current_password: str,
    expected_token_version: int,
) -> User:
    """Validate the account before changing OTP settings."""

    user = lock_user(db, user_id)

    if user is None or not user.is_active:
        raise OtpSettingsError(
            "Account is unavailable."
        )

    if user.token_version != expected_token_version:
        raise OtpSettingsError(
            "Your session has expired. Please log in again."
        )

    if not user.is_email_verified:
        raise OtpSettingsError(
            "Please verify your email address first."
        )

    if not verify_password(
        current_password,
        user.hashed_password,
    ):
        raise OtpSettingsError(
            "Current password is incorrect."
        )

    if user.is_email_otp_enabled == enabled:
        raise OtpSettingsError(
            "OTP authentication already has the requested setting."
        )

    return user


def request_otp_settings_change(
    db: Session,
    user_id: UUID,
    enabled: bool,
    current_password: str,
    expected_token_version: int,
) -> OtpChallengeResponse:
    """Request an OTP to enable or disable authentication."""

    purpose = get_settings_otp_purpose(enabled)

    try:
        user = validate_otp_settings_account(
            db=db,
            user_id=user_id,
            enabled=enabled,
            current_password=current_password,
            expected_token_version=expected_token_version,
        )

        recipient = user.email
        full_name = user.full_name

        challenge = create_email_otp(
            db=db,
            user_id=user.id,
            purpose=purpose,
            expected_token_version=expected_token_version,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    send_otp_email(
        recipient=recipient,
        full_name=full_name,
        otp=challenge.otp,
        purpose=purpose,
    )

    return OtpChallengeResponse(
        challenge_id=challenge.challenge_id,
        expires_at=challenge.expires_at,
        resend_after_seconds=settings.OTP_RESEND_COOLDOWN_SECONDS,
        message=(
            "A verification code has been sent "
            "to your registered email address."
        ),
    )


def confirm_otp_settings_change(
    db: Session,
    user_id: UUID,
    challenge_id: UUID,
    enabled: bool,
    otp: str,
    current_password: str,
    expected_token_version: int,
) -> None:
    """Confirm and apply an OTP authentication settings change."""

    purpose = get_settings_otp_purpose(enabled)

    try:
        user = validate_otp_settings_account(
            db=db,
            user_id=user_id,
            enabled=enabled,
            current_password=current_password,
            expected_token_version=expected_token_version,
        )

        consumed_otp = consume_email_otp(
            db=db,
            challenge_id=challenge_id,
            otp=otp,
            purpose=purpose,
            expected_user_id=user_id,
        )

        if consumed_otp is None:
            # Preserve failed verification attempts.
            db.commit()

            raise OtpSettingsError(
                "Invalid or expired verification code."
            )

        # Update the authentication preference.
        user.is_email_otp_enabled = enabled

        # Revoke existing authenticated sessions.
        user.token_version += 1

        # Invalidate existing password recovery links.
        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.PASSWORD_RESET,
        )

        # Invalidate existing email verification links.
        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
        )

        # Invalidate outstanding OTP challenges.
        invalidate_all_user_otps(
            db=db,
            user_id=user.id,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    logger.info(
        "Email OTP authentication settings updated."
    )