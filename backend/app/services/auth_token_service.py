import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.auth_token import AuthToken, AuthTokenType
from app.models.user import User


class InvalidAuthTokenError(Exception):
    """Raised when an authentication token is invalid."""


def generate_secure_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    return hashlib.sha256(
        token.encode("utf-8")
    ).hexdigest()


def get_token_expiration(
    token_type: AuthTokenType,
) -> datetime:
    now = datetime.now(UTC)

    if token_type == AuthTokenType.EMAIL_VERIFICATION:
        return now + timedelta(
            hours=settings.EMAIL_VERIFICATION_EXPIRE_HOURS
        )

    if token_type == AuthTokenType.PASSWORD_RESET:
        return now + timedelta(
            minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES
        )

    raise ValueError("Unsupported authentication token type.")


def invalidate_existing_tokens(
    db: Session,
    user_id: UUID,
    token_type: AuthTokenType,
) -> None:
    statement = (
        update(AuthToken)
        .where(
            AuthToken.user_id == user_id,
            AuthToken.token_type == token_type,
            AuthToken.used_at.is_(None),
        )
        .values(
            used_at=datetime.now(UTC),
        )
    )

    db.execute(statement)


def create_auth_token(
    db: Session,
    user_id: UUID,
    token_type: AuthTokenType,
) -> str:
    # Serialize token creation for the same account.
    user = db.scalar(
        select(User)
        .where(User.id == user_id)
        .with_for_update()
    )

    if user is None or not user.is_active:
        raise InvalidAuthTokenError(
            "Invalid or inactive account."
        )

    invalidate_existing_tokens(
        db=db,
        user_id=user_id,
        token_type=token_type,
    )

    raw_token = generate_secure_token()

    auth_token = AuthToken(
        user_id=user_id,
        token_hash=hash_token(raw_token),
        token_type=token_type,
        expires_at=get_token_expiration(token_type),
    )

    db.add(auth_token)
    db.flush()

    return raw_token


def validate_auth_token(
    db: Session,
    raw_token: str,
    token_type: AuthTokenType,
) -> AuthToken:
    if not raw_token or len(raw_token) > 256:
        raise InvalidAuthTokenError(
            "Invalid or expired token."
        )

    token_hash = hash_token(raw_token)

    # Identify the account before acquiring locks.
    user_id = db.scalar(
        select(AuthToken.user_id).where(
            AuthToken.token_hash == token_hash,
            AuthToken.token_type == token_type,
        )
    )

    if user_id is None:
        raise InvalidAuthTokenError(
            "Invalid or expired token."
        )

    # Lock the account first to maintain consistent lock order.
    user = db.scalar(
        select(User)
        .where(User.id == user_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    if user is None or not user.is_active:
        raise InvalidAuthTokenError(
            "Invalid or expired token."
        )

    auth_token = db.scalar(
        select(AuthToken)
        .where(
            AuthToken.token_hash == token_hash,
            AuthToken.token_type == token_type,
            AuthToken.used_at.is_(None),
            AuthToken.expires_at > datetime.now(UTC),
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    if auth_token is None:
        raise InvalidAuthTokenError(
            "Invalid or expired token."
        )

    return auth_token


def consume_auth_token(
    db: Session,
    raw_token: str,
    token_type: AuthTokenType,
) -> AuthToken:
    auth_token = validate_auth_token(
        db=db,
        raw_token=raw_token,
        token_type=token_type,
    )

    auth_token.used_at = datetime.now(UTC)

    db.flush()

    return auth_token