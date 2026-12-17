from typing import Literal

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

    # Cross-Origin Resource Sharing configuration
    CORS_ALLOWED_ORIGINS: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ],
        min_length=1,
    )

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

    # Attachment storage configuration
    STORAGE_PROVIDER: Literal["disabled", "local", "r2"] = "disabled"

    ATTACHMENT_STORAGE_PATH: str = Field(
        default="/app/uploads/attachments",
        min_length=1,
    )

    ATTACHMENT_MAX_FILE_SIZE: int = Field(
        default=10 * 1024 * 1024,
        gt=0,
        le=10 * 1024 * 1024,
    )

    ATTACHMENT_REQUEST_OVERHEAD_BYTES: int = Field(
        default=1024 * 1024,
        ge=64 * 1024,
        le=1024 * 1024,
    )

    @property
    def attachment_max_request_size(self) -> int:
        return (
            self.ATTACHMENT_MAX_FILE_SIZE
            + self.ATTACHMENT_REQUEST_OVERHEAD_BYTES
        )

    ATTACHMENT_MAX_FILES_PER_TASK: int = Field(
        default=10,
        ge=1,
        le=10,
    )

    ATTACHMENT_MAX_TOTAL_SIZE_PER_TASK: int = Field(
        default=100 * 1024 * 1024,
        gt=0,
        le=100 * 1024 * 1024,
    )

    ATTACHMENT_ALLOWED_CONTENT_TYPES: tuple[str, ...] = (
        "image/png",
        "image/jpeg",
        "image/webp",
        "application/pdf",
    )

    ATTACHMENT_ALLOWED_EXTENSIONS: tuple[str, ...] = (
        ".png",
        ".jpg",
        ".jpeg",
        ".webp",
        ".pdf",
    )

    ATTACHMENT_MAX_CAPTION_LENGTH: int = Field(
        default=500,
        ge=1,
        le=2000,
    )

   # Attachment reconciliation configuration
    ATTACHMENT_RECONCILIATION_GRACE_SECONDS: int = Field(
        default=86400,
        ge=3600,
    )

    ATTACHMENT_RECONCILIATION_CLEANUP_ENABLED: bool = False

    ATTACHMENT_RECONCILIATION_MAX_DELETE_FILES: int = Field(
        default=100,
        ge=1,
        le=1000,
    )

    # Environment configuration
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()