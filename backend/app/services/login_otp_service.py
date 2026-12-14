from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    verify_password,
)
from app.models.email_otp import EmailOtp, EmailOtpPurpose
from app.models.user import User
from app.schemas.auth import (
    LoginOtpRequiredResponse,
    LoginResponse,
    LoginSuccessResponse,
    TokenResponse,
)
from app.schemas.user import UserResponse
from app.services.auth_service import (
    authenticate_credentials,
    requires_email_otp,
)
from app.services.email_otp_service import (
    EmailOtpChallenge,
    InvalidEmailOtpError,
    consume_email_otp,
    create_email_otp,
    lock_user,
)
from app.services.email_service import send_otp_email


class LoginAuthenticationError(Exception):
    """Raised when login authentication fails."""


def build_login_otp_response(
    challenge: EmailOtpChallenge,
) -> LoginOtpRequiredResponse:
    return LoginOtpRequiredResponse(
        challenge_id=challenge.challenge_id,
        expires_at=challenge.expires_at,
        resend_after_seconds=(
            settings.OTP_RESEND_COOLDOWN_SECONDS
        ),
    )


def initiate_login(
    db: Session,
    email: str,
    password: str,
) -> LoginResponse:
    """
    Authenticate credentials and determine whether
    email OTP verification is required.
    """

    try:
        user = authenticate_credentials(
            db=db,
            email=email,
            password=password,
        )

        if user is None:
            raise LoginAuthenticationError(
                "Invalid email or password."
            )

        # Standard login for accounts without OTP.
        if not requires_email_otp(user):
            access_token = create_access_token(
                user_id=user.id,
                token_version=user.token_version,
            )

            result = LoginSuccessResponse(
                access_token=access_token,
                user=UserResponse.model_validate(user),
            )

            db.commit()

            return result

        # Fail closed if OTP account configuration is invalid.
        if not user.is_email_verified:
            raise LoginAuthenticationError(
                "Unable to complete authentication."
            )

        recipient = user.email
        full_name = user.full_name

        challenge = create_email_otp(
            db=db,
            user_id=user.id,
            purpose=EmailOtpPurpose.LOGIN,
            expected_token_version=user.token_version,
        )

        # Persist the challenge and release database locks
        # before contacting the external email provider.
        db.commit()

    except Exception:
        db.rollback()
        raise

    send_otp_email(
        recipient=recipient,
        full_name=full_name,
        otp=challenge.otp,
        purpose=EmailOtpPurpose.LOGIN,
    )

    return build_login_otp_response(challenge)


def verify_login_otp(
    db: Session,
    challenge_id: UUID,
    otp: str,
) -> TokenResponse:
    """
    Verify a login OTP and issue an access token only
    after successful challenge consumption.
    """

    try:
        user_id = db.scalar(
            select(EmailOtp.user_id).where(
                EmailOtp.id == challenge_id,
                EmailOtp.purpose == EmailOtpPurpose.LOGIN,
            )
        )

        if user_id is None:
            raise LoginAuthenticationError(
                "Invalid or expired verification code."
            )

        consumed_otp = consume_email_otp(
            db=db,
            challenge_id=challenge_id,
            otp=otp,
            purpose=EmailOtpPurpose.LOGIN,
            expected_user_id=user_id,
        )

        if consumed_otp is None:
            # Persist failed attempts before returning
            # an authentication error.
            db.commit()

            raise LoginAuthenticationError(
                "Invalid or expired verification code."
            )

        user = db.get(User, user_id)

        if (
            user is None
            or not user.is_active
            or not user.is_email_verified
            or not user.is_email_otp_enabled
        ):
            raise LoginAuthenticationError(
                "Unable to complete authentication."
            )

        access_token = create_access_token(
            user_id=user.id,
            token_version=user.token_version,
        )

        result = TokenResponse(
            access_token=access_token,
            user=UserResponse.model_validate(user),
        )

        db.commit()

        return result

    except Exception:
        db.rollback()
        raise


def resend_login_otp(
    db: Session,
    challenge_id: UUID,
    password: str,
) -> LoginOtpRequiredResponse:
    """
    Issue a replacement login OTP after validating
    the previous challenge and account password.
    """

    try:
        user_id = db.scalar(
            select(EmailOtp.user_id).where(
                EmailOtp.id == challenge_id,
                EmailOtp.purpose == EmailOtpPurpose.LOGIN,
            )
        )

        if user_id is None:
            raise LoginAuthenticationError(
                "Invalid login challenge."
            )

        user = lock_user(
            db=db,
            user_id=user_id,
        )

        if (
            user is None
            or not user.is_active
            or not user.is_email_verified
            or not user.is_email_otp_enabled
        ):
            raise LoginAuthenticationError(
                "Invalid login challenge."
            )

        previous_challenge = db.scalar(
            select(EmailOtp)
            .where(
                EmailOtp.id == challenge_id,
                EmailOtp.user_id == user_id,
                EmailOtp.purpose == EmailOtpPurpose.LOGIN,
            )
            .with_for_update()
            .execution_options(populate_existing=True)
        )

        now = datetime.now(UTC)

        if (
            previous_challenge is None
            or previous_challenge.used_at is not None
            or previous_challenge.invalidated_at is not None
            or previous_challenge.expires_at <= now
            or previous_challenge.token_version
            != user.token_version
        ):
            raise LoginAuthenticationError(
                "Invalid or expired login challenge."
            )

        if not verify_password(
            password,
            user.hashed_password,
        ):
            raise LoginAuthenticationError(
                "Invalid login credentials."
            )

        recipient = user.email
        full_name = user.full_name

        challenge = create_email_otp(
            db=db,
            user_id=user.id,
            purpose=EmailOtpPurpose.LOGIN,
            expected_token_version=user.token_version,
        )

        db.commit()

    except InvalidEmailOtpError:
        db.rollback()

        raise LoginAuthenticationError(
            "Unable to resend verification code."
        ) from None

    except Exception:
        db.rollback()
        raise

    send_otp_email(
        recipient=recipient,
        full_name=full_name,
        otp=challenge.otp,
        purpose=EmailOtpPurpose.LOGIN,
    )

    return build_login_otp_response(challenge)