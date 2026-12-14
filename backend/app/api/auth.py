from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user as get_authenticated_user,
)
from app.api.deps import require_admin
from app.core.config import settings
from app.db.database import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthMessageResponse,
    ChangePasswordRequest,
    ConfirmOtpSettingsChange,
    ForgotPasswordRequest,
    LoginOtpRequiredResponse,
    LoginRequest,
    LoginResponse,
    OtpChallengeResponse,
    PasswordOtpChallengeResponse,
    RequestEmailOtpRequest,
    RequestOtpSettingsChange,
    RequestPasswordOtpRequest,
    ResendLoginOtpRequest,
    ResetPasswordRequest,
    ResetPasswordWithOtpRequest,
    TokenResponse,
    VerifyEmailOtpRequest,
    VerifyLoginOtpRequest,
)
from app.schemas.user import UserRegister, UserResponse
from app.services.auth_service import register_user
from app.services.auth_token_service import InvalidAuthTokenError
from app.services.email_otp_service import (
    EmailOtpRateLimitError,
    InvalidEmailOtpError,
)
from app.services.email_service import EmailDeliveryError
from app.services.email_verification_otp_service import (
    EmailVerificationOtpError,
    request_email_verification_otp,
    verify_email_verification_otp,
)
from app.services.login_otp_service import (
    LoginAuthenticationError,
    initiate_login,
    resend_login_otp,
    verify_login_otp,
)
from app.services.otp_settings_service import (
    OtpSettingsError,
    confirm_otp_settings_change,
    request_otp_settings_change,
)
from app.services.password_otp_service import (
    PasswordOtpError,
    request_password_reset_otp,
    reset_password_with_otp,
)
from app.services.password_service import (
    PasswordChangeError,
    change_password,
    request_password_reset,
    reset_password,
)

router = APIRouter()


# ============================================================
# REGISTRATION
# ============================================================


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: UserRegister,
    db: Session = Depends(get_db),
):
    """Register a new user account."""

    try:
        user = register_user(
            db=db,
            full_name=payload.full_name,
            email=payload.email,
            password=payload.password,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error

    # Email verification is now performed using OTP
    # through My Profile > Account Security.

    db.refresh(user)

    return user


# ============================================================
# LOGIN AUTHENTICATION
# ============================================================


@router.post(
    "/login",
    response_model=LoginResponse,
)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
):
    """
    Authenticate account credentials.

    Return an access token when OTP is disabled.
    Return an OTP challenge when OTP is enabled.
    """

    try:
        return initiate_login(
            db=db,
            email=payload.email,
            password=payload.password,
        )

    except (
        LoginAuthenticationError,
        InvalidEmailOtpError,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to authenticate with the provided credentials.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from None

    except EmailOtpRateLimitError:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Too many verification requests. "
                "Please try again later."
            ),
        ) from None

    except EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Unable to send the verification code. "
                "Please try again later."
            ),
            headers={
                "Retry-After": str(
                    settings.OTP_RESEND_COOLDOWN_SECONDS
                ),
            },
        ) from None


@router.post(
    "/login/verify-otp",
    response_model=TokenResponse,
)
def verify_login_otp_endpoint(
    payload: VerifyLoginOtpRequest,
    db: Session = Depends(get_db),
):
    """Verify a login OTP challenge and issue a JWT."""

    try:
        return verify_login_otp(
            db=db,
            challenge_id=payload.challenge_id,
            otp=payload.otp,
        )

    except LoginAuthenticationError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired verification code.",
        ) from None


@router.post(
    "/login/resend-otp",
    response_model=LoginOtpRequiredResponse,
)
def resend_login_otp_endpoint(
    payload: ResendLoginOtpRequest,
    db: Session = Depends(get_db),
):
    """Request a replacement login verification code."""

    try:
        return resend_login_otp(
            db=db,
            challenge_id=payload.challenge_id,
            password=payload.password,
        )

    except (
        LoginAuthenticationError,
        InvalidEmailOtpError,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=(
                "Invalid or expired login challenge. "
                "Please sign in again."
            ),
        ) from None

    except EmailOtpRateLimitError:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Too many verification requests. "
                "Please try again later."
            ),
        ) from None

    except EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Unable to send the verification code. "
                "Please try again later."
            ),
            headers={
                "Retry-After": str(
                    settings.OTP_RESEND_COOLDOWN_SECONDS
                ),
            },
        ) from None


# ============================================================
# EMAIL VERIFICATION OTP
# ============================================================


@router.post(
    "/email/request-otp",
    response_model=OtpChallengeResponse,
)
def request_email_otp_endpoint(
    payload: RequestEmailOtpRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_authenticated_user),
):
    """
    Request an OTP to verify the authenticated
    user's registered email address.
    """

    try:
        return request_email_verification_otp(
            db=db,
            user_id=current_user.id,
            current_password=payload.current_password,
            expected_token_version=current_user.token_version,
        )

    except EmailVerificationOtpError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from None

    except InvalidEmailOtpError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to request email verification.",
        ) from None

    except EmailOtpRateLimitError:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=(
                "Too many verification requests. "
                "Please try again later."
            ),
        ) from None

    except EmailDeliveryError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Unable to send the verification code. "
                "Please try again later."
            ),
            headers={
                "Retry-After": str(
                    settings.OTP_RESEND_COOLDOWN_SECONDS
                ),
            },
        ) from None


@router.post(
    "/email/verify-otp",
    response_model=AuthMessageResponse,
)
def verify_email_otp_endpoint(
    payload: VerifyEmailOtpRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_authenticated_user),
):
    """Verify email ownership using the submitted OTP."""

    try:
        verify_email_verification_otp(
            db=db,
            user_id=current_user.id,
            challenge_id=payload.challenge_id,
            otp=payload.otp,
            current_password=payload.current_password,
            expected_token_version=current_user.token_version,
        )

        return AuthMessageResponse(
            success=True,
            message=(
                "Email address verified successfully. "
                "Please sign in again."
            ),
        )

    except EmailVerificationOtpError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from None

    except InvalidEmailOtpError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        ) from None


# ============================================================
# DEPRECATED EMAIL VERIFICATION ENDPOINTS
# ============================================================


@router.post(
    "/verify-email",
    response_model=AuthMessageResponse,
    deprecated=True,
)
def verify_email_endpoint():
    """Legacy email verification links are no longer supported."""

    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail=(
            "Email verification links are no longer supported. "
            "Please sign in and verify your email through "
            "My Profile > Account Security."
        ),
    )


@router.post(
    "/resend-verification",
    response_model=AuthMessageResponse,
    deprecated=True,
)
def resend_verification_endpoint():
    """Legacy email verification resend endpoint."""

    raise HTTPException(
        status_code=status.HTTP_410_GONE,
        detail=(
            "Please sign in and request an email verification "
            "code through My Profile > Account Security."
        ),
    )


# ============================================================
# PASSWORD RECOVERY
# ============================================================


@router.post(
    "/password/request-otp",
    response_model=PasswordOtpChallengeResponse,
)
def request_password_otp_endpoint(
    payload: RequestPasswordOtpRequest,
    db: Session = Depends(get_db),
):
    """Request a password recovery OTP with a generic response."""

    return request_password_reset_otp(
        db=db,
        email=payload.email,
    )


@router.post(
    "/password/reset-with-otp",
    response_model=AuthMessageResponse,
)
def reset_password_with_otp_endpoint(
    payload: ResetPasswordWithOtpRequest,
    db: Session = Depends(get_db),
):
    """Reset a password using a valid single-use OTP."""

    try:
        reset_password_with_otp(
            db=db,
            challenge_id=payload.challenge_id,
            email=payload.email,
            otp=payload.otp,
            new_password=payload.new_password,
        )

    except (PasswordOtpError, InvalidEmailOtpError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        ) from None

    return AuthMessageResponse(
        success=True,
        message=(
            "Password reset successfully. "
            "Please log in using your new password."
        ),
    )


@router.post(
    "/forgot-password",
    response_model=AuthMessageResponse,
)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    """Request a password reset link."""

    request_password_reset(
        db=db,
        email=payload.email,
    )

    return AuthMessageResponse(
        message=(
            "If an eligible account exists, "
            "a password reset email will be requested."
        ),
    )


@router.post(
    "/reset-password",
    response_model=AuthMessageResponse,
)
def reset_user_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Reset a password using a valid password reset token."""

    try:
        reset_password(
            db=db,
            raw_token=payload.token,
            new_password=payload.new_password,
        )

    except InvalidAuthTokenError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset link.",
        ) from None

    return AuthMessageResponse(
        message=(
            "Password reset successfully. "
            "Please log in using your new password."
        ),
    )


# ============================================================
# ACCOUNT PASSWORD MANAGEMENT
# ============================================================


@router.post(
    "/change-password",
    response_model=AuthMessageResponse,
)
def change_user_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_authenticated_user),
    db: Session = Depends(get_db),
):
    """Change the authenticated user's password."""

    try:
        change_password(
            db=db,
            user_id=current_user.id,
            current_password=payload.current_password,
            new_password=payload.new_password,
            expected_token_version=current_user.token_version,
        )

    except PasswordChangeError as error:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from None

    return AuthMessageResponse(
        message=(
            "Password changed successfully. "
            "Please log in using your new password."
        ),
    )


# ============================================================
# CURRENT USER PROFILE
# ============================================================


@router.get(
    "/me",
    response_model=UserResponse,
)
def get_me(
    current_user: User = Depends(get_authenticated_user),
):
    """Return the authenticated user's profile."""

    return current_user


# ============================================================
# ROLE-BASED ACCESS CONTROL
# ============================================================


@router.get("/admin-check")
def admin_check(
    current_user: User = Depends(require_admin),
):
    """Validate administrator access."""

    return {
        "success": True,
        "message": "Administrator access granted",
        "data": {
            "email": current_user.email,
            "role": current_user.role.value,
        },
    }


@router.get("/member-check")
def member_check(
    current_user: User = Depends(get_authenticated_user),
):
    """Validate authenticated member access."""

    return {
        "success": True,
        "message": "Authenticated user access granted",
        "data": {
            "email": current_user.email,
            "role": current_user.role.value,
        },
    }

@router.post("/otp/settings/request", response_model=OtpChallengeResponse)
def request_otp_settings_endpoint(
    payload: RequestOtpSettingsChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_authenticated_user),
):
    try:
        return request_otp_settings_change(
            db=db,
            user_id=current_user.id,
            enabled=payload.enabled,
            current_password=payload.current_password,
            expected_token_version=current_user.token_version,
        )
    except OtpSettingsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except InvalidEmailOtpError:
        raise HTTPException(
            status_code=400, detail="Unable to request verification code."
        ) from None
    except EmailOtpRateLimitError:
        raise HTTPException(
            status_code=429,
            detail="Too many verification requests. Please try again later.",
        ) from None
    except EmailDeliveryError:
        raise HTTPException(
            status_code=503,
            detail="Unable to send verification code. Please try again later.",
            headers={"Retry-After": str(settings.OTP_RESEND_COOLDOWN_SECONDS)},
        ) from None


@router.post("/otp/settings/confirm", response_model=AuthMessageResponse)
def confirm_otp_settings_endpoint(
    payload: ConfirmOtpSettingsChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_authenticated_user),
):
    try:
        confirm_otp_settings_change(
            db=db,
            user_id=current_user.id,
            challenge_id=payload.challenge_id,
            enabled=payload.enabled,
            otp=payload.otp,
            current_password=payload.current_password,
            expected_token_version=current_user.token_version,
        )
    except OtpSettingsError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    except InvalidEmailOtpError:
        raise HTTPException(
            status_code=400, detail="Invalid or expired verification code."
        ) from None
    action = "enabled" if payload.enabled else "disabled"
    return AuthMessageResponse(
        success=True,
        message=f"Email OTP authentication {action} successfully. Please sign in again.",
    )
