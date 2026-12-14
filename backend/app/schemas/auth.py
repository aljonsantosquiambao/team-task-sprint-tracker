from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.config import settings
from app.schemas.user import UserResponse


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr

    password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class LoginSuccessResponse(TokenResponse):
    otp_required: Literal[False] = False


class LoginOtpRequiredResponse(BaseModel):
    otp_required: Literal[True] = True

    challenge_id: UUID
    expires_at: datetime
    resend_after_seconds: int

    message: str = (
        "Enter the verification code sent to your email."
    )


LoginResponse = Annotated[
    LoginSuccessResponse | LoginOtpRequiredResponse,
    Field(discriminator="otp_required"),
]


OtpCode = Annotated[
    str,
    Field(
        min_length=settings.OTP_LENGTH,
        max_length=settings.OTP_LENGTH,
        pattern=r"^[0-9]+$",
        repr=False,
    ),
]


class VerifyLoginOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    challenge_id: UUID
    otp: OtpCode


class ResendLoginOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    challenge_id: UUID

    password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )


class RequestEmailOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )


class VerifyEmailOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    challenge_id: UUID
    otp: OtpCode

    current_password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )


class RequestPasswordOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class ResetPasswordWithOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    challenge_id: UUID
    email: EmailStr
    otp: OtpCode

    new_password: str = Field(
        min_length=8,
        max_length=128,
        repr=False,
    )


class OtpChallengeResponse(BaseModel):
    challenge_id: UUID
    expires_at: datetime
    resend_after_seconds: int
    message: str


class PasswordOtpChallengeResponse(BaseModel):
    challenge_id: UUID
    expires_at: datetime
    resend_after_seconds: int

    message: str = (
        "If an eligible account exists, "
        "a verification code will be requested."
    )


class RequestOtpSettingsChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool

    current_password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )


class ConfirmOtpSettingsChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    challenge_id: UUID
    enabled: bool
    otp: OtpCode

    current_password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )


# Existing email verification link schemas


class VerifyEmailRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(
        min_length=32,
        max_length=256,
        repr=False,
    )


class ResendVerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


# Existing password reset link schemas


class ForgotPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class ResetPasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(
        min_length=32,
        max_length=256,
        repr=False,
    )

    new_password: str = Field(
        min_length=8,
        max_length=128,
        repr=False,
    )


# Existing change password schema


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(
        min_length=1,
        max_length=128,
        repr=False,
    )

    new_password: str = Field(
        min_length=8,
        max_length=128,
        repr=False,
    )


class AuthMessageResponse(BaseModel):
    success: bool = True
    message: str