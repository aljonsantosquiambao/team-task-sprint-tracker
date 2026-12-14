import hashlib
import hmac
import secrets
from uuid import UUID

from app.core.config import settings
from app.models.email_otp import EmailOtpPurpose


def get_otp_secret() -> bytes:
    """Return the dedicated OTP signing secret."""

    secret = settings.OTP_SECRET_KEY

    if len(secret) != 64:
        raise RuntimeError(
            "OTP_SECRET_KEY must contain 64 hexadecimal characters."
        )

    if hmac.compare_digest(secret, settings.SECRET_KEY):
        raise RuntimeError(
            "OTP_SECRET_KEY must be different from SECRET_KEY."
        )

    try:
        key = bytes.fromhex(secret)
    except ValueError as exc:
        raise RuntimeError(
            "OTP_SECRET_KEY must be a valid hexadecimal string."
        ) from exc

    if len(key) != 32:
        raise RuntimeError("Invalid OTP secret length.")

    return key


def generate_otp() -> str:
    """Generate a cryptographically secure numeric OTP."""

    length = settings.OTP_LENGTH

    return "".join(
        secrets.choice("0123456789")
        for _ in range(length)
    )


def is_valid_otp_format(otp: str) -> bool:
    """Validate the OTP length and numeric format."""

    return (
        isinstance(otp, str)
        and len(otp) == settings.OTP_LENGTH
        and otp.isascii()
        and otp.isdigit()
    )


def hash_otp(
    otp: str,
    challenge_id: UUID,
    user_id: UUID,
    purpose: EmailOtpPurpose,
) -> str:
    """Create a challenge-specific HMAC-SHA256 digest."""

    if not is_valid_otp_format(otp):
        raise ValueError("Invalid OTP format.")

    payload = (
        f"v1:{challenge_id}:{user_id}:{purpose.value}:{otp}"
    ).encode()

    return hmac.new(
        key=get_otp_secret(),
        msg=payload,
        digestmod=hashlib.sha256,
    ).hexdigest()


def verify_otp_hash(
    otp: str,
    stored_hash: str,
    challenge_id: UUID,
    user_id: UUID,
    purpose: EmailOtpPurpose,
) -> bool:
    """Compare OTP digests using constant-time comparison."""

    if not is_valid_otp_format(otp):
        return False

    calculated_hash = hash_otp(
        otp=otp,
        challenge_id=challenge_id,
        user_id=user_id,
        purpose=purpose,
    )

    return hmac.compare_digest(
        calculated_hash,
        stored_hash,
    )