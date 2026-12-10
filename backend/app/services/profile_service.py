
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.user import UserProfileUpdate


def update_user_profile(
    db: Session,
    current_user: User,
    payload: UserProfileUpdate,
) -> User:
    """Update the authenticated user's personal profile."""

    allowed_fields = {
        "full_name",
        "position",
        "office",
        "division",
        "default_approver_name",
        "default_approver_position",
    }

    update_data = payload.model_dump(exclude_unset=True)

    for field, value in update_data.items():
        if field in allowed_fields:
            setattr(current_user, field, value)

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(current_user)

    return current_user
