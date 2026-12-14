from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import (
    create_access_token,
    hash_password,
    verify_password,
)
from app.models.user import User, UserRole


def register_user(
    db: Session,
    full_name: str,
    email: str,
    password: str,
) -> User:
    """Register a new member account."""

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        raise ValueError("Email address is already registered")

    new_user = User(
        full_name=full_name,
        email=email,
        hashed_password=hash_password(password),
        role=UserRole.MEMBER,
    )

    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    return new_user


def authenticate_credentials(
    db: Session,
    email: str,
    password: str,
) -> User | None:
    """
    Validate account credentials without issuing a JWT.
    """

    user = db.scalar(
        select(User)
        .where(User.email == email)
        .with_for_update()
        .execution_options(populate_existing=True)
    )

    if user is None:
        return None

    if not user.is_active:
        return None

    if not verify_password(
        password,
        user.hashed_password,
    ):
        return None

    return user


def requires_email_otp(user: User) -> bool:
    """Determine whether login requires Email OTP."""

    return user.is_email_otp_enabled


def authenticate_user(
    db: Session,
    email: str,
    password: str,
) -> tuple[User, str] | None:
    """
    Authenticate users who do not require Email OTP.

    Retained temporarily for compatibility with the
    existing authentication endpoint.
    """

    user = authenticate_credentials(
        db=db,
        email=email,
        password=password,
    )

    if user is None:
        return None

    # Never issue a JWT through the legacy login flow
    # when Email OTP is enabled.
    if requires_email_otp(user):
        return None

    access_token = create_access_token(
        user_id=user.id,
        token_version=user.token_version,
    )

    return user, access_token