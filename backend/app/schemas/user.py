
from datetime import datetime
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
)

from app.models.user import UserRole


class UserRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class UserResponse(BaseModel):
    id: UUID
    full_name: str
    position: str | None = None
    office: str | None = None
    division: str | None = None
    default_approver_name: str | None = None
    default_approver_position: str | None = None
    email: EmailStr
    role: UserRole
    is_active: bool

    is_email_verified: bool
    email_verified_at: datetime | None = None

    is_email_otp_enabled: bool
    password_changed_at: datetime | None = None

    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserProfileUpdate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    full_name: str | None = Field(
        default=None,
        min_length=2,
        max_length=150,
    )

    position: str | None = Field(
        default=None,
        max_length=150,
    )

    office: str | None = Field(
        default=None,
        max_length=255,
    )

    division: str | None = Field(
        default=None,
        max_length=150,
    )

    default_approver_name: str | None = Field(
        default=None,
        max_length=150,
    )

    default_approver_position: str | None = Field(
        default=None,
        max_length=150,
    )

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("Full name cannot be null")

        return value

    @field_validator(
        "position",
        "office",
        "division",
        "default_approver_name",
        "default_approver_position",
    )
    @classmethod
    def normalize_optional_fields(
        cls,
        value: str | None,
    ) -> str | None:
        if value is None:
            return None

        return value.strip() or None
