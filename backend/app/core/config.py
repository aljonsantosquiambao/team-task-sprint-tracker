from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Database configuration
    DATABASE_URL: str

    # JWT configuration
    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    # Email service configuration
    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "TaskFlow <onboarding@resend.dev>"
    FRONTEND_URL: str = "http://localhost:3000"

    # Email verification configuration
    EMAIL_VERIFICATION_EXPIRE_HOURS: int = Field(
        default=24,
        gt=0,
    )

    # Password reset configuration
    PASSWORD_RESET_EXPIRE_MINUTES: int = Field(
        default=30,
        gt=0,
    )

    # Email OTP configuration
    OTP_SECRET_KEY: str = ""

    OTP_LENGTH: int = Field(
        default=6,
        ge=6,
        le=8,
    )

    OTP_EXPIRE_MINUTES: int = Field(
        default=5,
        ge=1,
        le=15,
    )

    OTP_MAX_ATTEMPTS: int = Field(
        default=5,
        ge=1,
        le=5,
    )

    OTP_RESEND_COOLDOWN_SECONDS: int = Field(
        default=60,
        ge=60,
    )

    OTP_MAX_REQUESTS_PER_HOUR: int = Field(
        default=5,
        ge=1,
        le=10,
    )

    # Environment configuration
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
