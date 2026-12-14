import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import (
    hash_password,
    verify_password,
)
from app.models.auth_token import AuthToken, AuthTokenType
from app.models.user import User
from app.services.auth_token_service import (
    InvalidAuthTokenError,
    consume_auth_token,
    create_auth_token,
    invalidate_existing_tokens,
)
from app.services.email_otp_service import (
    invalidate_all_user_otps,
)
from app.services.email_service import (
    EmailDeliveryError,
    send_password_changed_email,
    send_password_reset_email,
)

logger = logging.getLogger(__name__)

PASSWORD_RESET_COOLDOWN_SECONDS = 60


def request_password_reset(
    db: Session,
    email: str,
) -> None:
    """Generate and send a secure password reset link."""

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
            db.rollback()
            return

        latest_token = db.scalar(
            select(AuthToken)
            .where(
                AuthToken.user_id == user.id,
                AuthToken.token_type
                == AuthTokenType.PASSWORD_RESET,
            )
            .order_by(AuthToken.created_at.desc())
            .limit(1)
        )

        cooldown_start = datetime.now(UTC) - timedelta(
            seconds=PASSWORD_RESET_COOLDOWN_SECONDS
        )

        if (
            latest_token is not None
            and latest_token.created_at > cooldown_start
        ):
            db.rollback()
            return

        recipient = user.email
        full_name = user.full_name

        raw_token = create_auth_token(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.PASSWORD_RESET,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    try:
        send_password_reset_email(
            recipient=recipient,
            full_name=full_name,
            token=raw_token,
        )

    except EmailDeliveryError:
        logger.warning(
            "Unable to send password reset email."
        )


def reset_password(
    db: Session,
    raw_token: str,
    new_password: str,
) -> None:
    """Reset a password using a valid single-use token."""

    try:
        auth_token = consume_auth_token(
            db=db,
            raw_token=raw_token,
            token_type=AuthTokenType.PASSWORD_RESET,
        )

        user = db.get(User, auth_token.user_id)

        if (
            user is None
            or not user.is_active
            or not user.is_email_verified
        ):
            raise InvalidAuthTokenError(
                "Invalid or expired password reset link."
            )

        user.hashed_password = hash_password(
            new_password
        )

        user.password_changed_at = datetime.now(UTC)

        # Invalidate all previously issued JWT sessions.
        user.token_version += 1

        # Invalidate remaining password reset tokens.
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

        # Invalidate all outstanding OTP challenges.
        invalidate_all_user_otps(
            db=db,
            user_id=user.id,
        )

        recipient = user.email
        full_name = user.full_name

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

class PasswordChangeError(Exception):
    """Raised when a password change cannot be completed."""


def change_password(
    db: Session,
    user_id: UUID,
    current_password: str,
    new_password: str,
    expected_token_version: int,
) -> None:
    """Change an authenticated user's password."""

    try:
        user = db.scalar(
            select(User)
            .where(User.id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

        if user is None or not user.is_active:
            raise PasswordChangeError(
                "Invalid or inactive account."
            )

        if user.token_version != expected_token_version:
            raise PasswordChangeError(
                "Session expired. Please log in again."
            )

        if not verify_password(
            current_password,
            user.hashed_password,
        ):
            raise PasswordChangeError(
                "Current password is incorrect."
            )

        if verify_password(
            new_password,
            user.hashed_password,
        ):
            raise PasswordChangeError(
                "New password must be different "
                "from your current password."
            )

        user.hashed_password = hash_password(
            new_password
        )

        user.password_changed_at = datetime.now(UTC)

        # Invalidate previously issued JWT sessions.
        user.token_version += 1

        # Invalidate existing password reset links.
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

        # Invalidate all outstanding OTP challenges.
        invalidate_all_user_otps(
            db=db,
            user_id=user.id,
        )

        recipient = user.email
        full_name = user.full_name
        is_email_verified = user.is_email_verified

        db.commit()

    except Exception:
        db.rollback()
        raise

    # Notify the verified account owner.
    if is_email_verified:
        try:
            send_password_changed_email(
                recipient=recipient,
                full_name=full_name,
            )

        except EmailDeliveryError:
            logger.warning(
                "Unable to send password change notification."
            )