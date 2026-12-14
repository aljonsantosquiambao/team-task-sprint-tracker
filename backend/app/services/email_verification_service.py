import logging
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.auth_token import AuthToken, AuthTokenType
from app.models.user import User
from app.services.auth_token_service import (
    consume_auth_token,
    create_auth_token,
    invalidate_existing_tokens,
)
from app.services.email_service import (
    EmailDeliveryError,
    send_verification_email,
)

logger = logging.getLogger(__name__)

VERIFICATION_RESEND_COOLDOWN_SECONDS = 60


def request_email_verification(
    db: Session,
    user_id: UUID,
) -> bool:
    """Generate and send an email verification link."""

    try:
        user = db.scalar(
            select(User)
            .where(User.id == user_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

        if (
            user is None
            or not user.is_active
            or user.is_email_verified
        ):
            db.rollback()
            return False

        # Prevent repeated verification requests.
        latest_token = db.scalar(
            select(AuthToken)
            .where(
                AuthToken.user_id == user.id,
                AuthToken.token_type
                == AuthTokenType.EMAIL_VERIFICATION,
            )
            .order_by(AuthToken.created_at.desc())
            .limit(1)
        )

        cooldown_start = datetime.now(UTC) - timedelta(
            seconds=VERIFICATION_RESEND_COOLDOWN_SECONDS
        )

        if (
            latest_token is not None
            and latest_token.created_at > cooldown_start
        ):
            db.rollback()
            return False

        recipient = user.email
        full_name = user.full_name

        raw_token = create_auth_token(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise

    # Send email only after the token is committed.
    try:
        send_verification_email(
            recipient=recipient,
            full_name=full_name,
            token=raw_token,
        )

    except EmailDeliveryError:
        logger.warning(
            "Unable to send verification email."
        )
        return False

    return True


def resend_email_verification(
    db: Session,
    email: str,
) -> None:
    """Request another verification email."""

    user_id = db.scalar(
        select(User.id).where(User.email == email)
    )

    if user_id is None:
        return

    request_email_verification(
        db=db,
        user_id=user_id,
    )


def verify_email(
    db: Session,
    raw_token: str,
) -> None:
    """Verify ownership of an email address."""

    try:
        auth_token = consume_auth_token(
            db=db,
            raw_token=raw_token,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
        )

        user = db.get(User, auth_token.user_id)

        if user is None:
            raise ValueError("Invalid account.")

        if not user.is_email_verified:
            user.is_email_verified = True
            user.email_verified_at = datetime.now(UTC)

        invalidate_existing_tokens(
            db=db,
            user_id=user.id,
            token_type=AuthTokenType.EMAIL_VERIFICATION,
        )

        db.commit()

    except Exception:
        db.rollback()
        raise