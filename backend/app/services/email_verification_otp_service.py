from datetime import UTC, datetime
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


class EmailVerificationOtpError(Exception):
    """Raised when email OTP verification fails."""


def validate_verification_account(
    db: Session,
    user_id: UUID,
    current_password: str,
    expected_token_version: int,
) -> User:
    """
    Validate the authenticated account before
    requesting or verifying an email OTP.
    """

    user = lock_user(
        db=db,
        user_id=user_id,
    )

    if user is None or not user.is_active:
        raise EmailVerificationOtpError(
            "Invalid account."
        )

    if user.token_version != expected_token_version:
        raise EmailVerificationOtpError(
            "Session expired. Please sign in again."
        )

    if user.is_email_verified:
        raise EmailVerificationOtpError(
            "Email address is already verified."
        )

    if not verify_password(
        current_password,
        user.hashed_password,
    ):
        raise EmailVerificationOtpError(
            "Incorrect current password."
        )

    return user


def request_email_verification_otp(
    db: Session,
    user_id: UUID,
    current_password: str,
    expected_token_version: int,
) -> OtpChallengeResponse:
    """
    Generate and send an OTP for email verification.
    """

    try:
        user = validate_verification_account(
            db=db,
            user_id=user_id,
            current_password=current_password,
            expected_token_version=expected_token_version,
        )

        recipient = user.email
        full_name = user.full_name

        challenge = create_email_otp(
            db=db,
            user_id=user.id,
            purpose=EmailOtpPurpose.EMAIL_VERIFICATION,
            expected_token_version=user.token_version,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    # Send only after committing the OTP challenge.
    send_otp_email(
        recipient=recipient,
        full_name=full_name,
        otp=challenge.otp,
        purpose=EmailOtpPurpose.EMAIL_VERIFICATION,
    )

    return OtpChallengeResponse(
        challenge_id=challenge.challenge_id,
        expires_at=challenge.expires_at,
        resend_after_seconds=(
            settings.OTP_RESEND_COOLDOWN_SECONDS
        ),
        message=(
            "A verification code has been sent "
            "to your registered email address."
        ),
    )


def verify_email_verification_otp(
    db: Session,
    user_id: UUID,
    challenge_id: UUID,
    otp: str,
    current_password: str,
    expected_token_version: int,
) -> None:
    """
    Verify email ownership using a single-use OTP.
    """

    try:
        user = validate_verification_account(
            db=db,
            user_id=user_id,
            current_password=current_password,
            expected_token_version=expected_token_version,
        )

        consumed_otp = consume_email_otp(
            db=db,
            challenge_id=challenge_id,
            otp=otp,
            purpose=EmailOtpPurpose.EMAIL_VERIFICATION,
            expected_user_id=user.id,
        )

        if consumed_otp is None:
            # Preserve failed verification attempts.
            db.commit()

            raise EmailVerificationOtpError(
                "Invalid or expired verification code."
            )

        # Mark the registered email as verified.
        user.is_email_verified = True
        user.email_verified_at = datetime.now(UTC)

        # Revoke previously issued access tokens.
        user.token_version += 1

        # Invalidate outstanding verification links.
        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
        )

        # Invalidate outstanding password reset links.
        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.PASSWORD_RESET,
        )

        # Invalidate remaining OTP challenges.
        invalidate_all_user_otps(
            db=db,
            user_id=user.id,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise