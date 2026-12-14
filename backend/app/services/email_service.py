import logging
from html import escape
from urllib.parse import urlencode

import httpx

from app.core.config import settings
from app.core.otp_security import is_valid_otp_format
from app.models.email_otp import EmailOtpPurpose

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"


class EmailDeliveryError(Exception):
    """Raised when an email cannot be delivered."""


def send_email(
    recipient: str,
    subject: str,
    html_content: str,
    text_content: str,
) -> None:
    if not settings.RESEND_API_KEY.strip():
        raise EmailDeliveryError(
            "Email service is not configured."
        )

    payload = {
        "from": settings.EMAIL_FROM,
        "to": [recipient],
        "subject": subject,
        "html": html_content,
        "text": text_content,
    }

    headers = {
        "Authorization": f"Bearer {settings.RESEND_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        with httpx.Client(timeout=15.0) as client:
            response = client.post(
                RESEND_API_URL,
                headers=headers,
                json=payload,
            )
            response.raise_for_status()

    except httpx.HTTPStatusError as exc:
        logger.error(
            "Email delivery failed. HTTP status: %s",
            exc.response.status_code,
        )
        raise EmailDeliveryError(
            "Unable to send email."
        ) from None

    except httpx.RequestError:
        logger.error("Email service connection failed.")
        raise EmailDeliveryError(
            "Unable to connect to email service."
        ) from None


def build_email_link(path: str, token: str) -> str:
    frontend_url = settings.FRONTEND_URL.rstrip("/")
    query = urlencode({"token": token})

    return f"{frontend_url}/{path.lstrip('/')}?{query}"


def build_email_template(
    full_name: str,
    heading: str,
    message: str,
    button_text: str | None = None,
    button_url: str | None = None,
    footer_message: str = "",
) -> str:
    button_html = ""

    if button_text and button_url:
        button_html = f"""
        <div style="text-align:center;margin:30px 0;">
            <a href="{escape(button_url, quote=True)}"
               style="background:#2563eb;
                      color:#ffffff;
                      padding:14px 28px;
                      text-decoration:none;
                      border-radius:8px;
                      display:inline-block;
                      font-weight:bold;">
                {escape(button_text)}
            </a>
        </div>

        <p style="font-size:12px;color:#64748b;">
            If the button does not work, copy this link
            into your browser:
        </p>

        <p style="font-size:12px;word-break:break-all;">
            {escape(button_url)}
        </p>
        """

    return f"""
    <!DOCTYPE html>
    <html lang="en">
    <body style="margin:0;
                 padding:30px 15px;
                 background:#f1f5f9;
                 font-family:Arial,sans-serif;
                 color:#334155;">

        <div style="max-width:600px;
                    margin:auto;
                    background:#ffffff;
                    border-radius:12px;
                    overflow:hidden;
                    border:1px solid #e2e8f0;">

            <div style="background:#2563eb;
                        padding:25px;
                        text-align:center;
                        color:#ffffff;">

                <h1 style="margin:0;">TaskFlow</h1>

                <p style="margin:8px 0 0;">
                    Team Task &amp; Sprint Tracker
                </p>
            </div>

            <div style="padding:32px;line-height:1.7;">

                <h2 style="color:#0f172a;">
                    {escape(heading)}
                </h2>

                <p>Hello {escape(full_name)},</p>

                <p>{escape(message)}</p>

                {button_html}

                <p style="font-size:13px;color:#64748b;">
                    {escape(footer_message)}
                </p>

                <p>
                    Regards,<br>
                    <strong>TaskFlow Team</strong>
                </p>

            </div>

            <div style="background:#f8fafc;
                        padding:20px;
                        text-align:center;
                        font-size:12px;
                        color:#64748b;">

                TaskFlow | Team Task &amp; Sprint Tracker
                <br>
                This is an automated email.
                Please do not reply.

            </div>
        </div>
    </body>
    </html>
    """


def send_verification_email(
    recipient: str,
    full_name: str,
    token: str,
) -> None:
    verification_url = build_email_link(
        "verify-email",
        token,
    )

    message = (
        "Thank you for registering with TaskFlow. "
        "Please verify your email address to confirm "
        "ownership of your account."
    )

    footer = (
        "This verification link expires in "
        f"{settings.EMAIL_VERIFICATION_EXPIRE_HOURS} hours. "
        "If you did not create this account, "
        "you can ignore this email."
    )

    send_email(
        recipient=recipient,
        subject="Verify your TaskFlow email address",
        html_content=build_email_template(
            full_name=full_name,
            heading="Verify your email address",
            message=message,
            button_text="Verify Email Address",
            button_url=verification_url,
            footer_message=footer,
        ),
        text_content=(
            f"Hello {full_name},\n\n"
            f"{message}\n\n"
            f"{verification_url}\n\n"
            f"{footer}"
        ),
    )


def send_password_reset_email(
    recipient: str,
    full_name: str,
    token: str,
) -> None:
    reset_url = build_email_link(
        "reset-password",
        token,
    )

    message = (
        "We received a request to reset your TaskFlow "
        "password. Click the button below to create "
        "a new password."
    )

    footer = (
        "This password reset link expires in "
        f"{settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes. "
        "If you did not request a password reset, "
        "you can safely ignore this email."
    )

    send_email(
        recipient=recipient,
        subject="Reset your TaskFlow password",
        html_content=build_email_template(
            full_name=full_name,
            heading="Reset your password",
            message=message,
            button_text="Reset Password",
            button_url=reset_url,
            footer_message=footer,
        ),
        text_content=(
            f"Hello {full_name},\n\n"
            f"{message}\n\n"
            f"{reset_url}\n\n"
            f"{footer}"
        ),
    )


def send_password_changed_email(
    recipient: str,
    full_name: str,
) -> None:
    message = (
        "Your TaskFlow account password has been "
        "successfully changed."
    )

    footer = (
        "If you did not make this change, "
        "reset your password immediately and contact "
        "the application administrator."
    )

    send_email(
        recipient=recipient,
        subject="Your TaskFlow password has changed",
        html_content=build_email_template(
            full_name=full_name,
            heading="Password changed successfully",
            message=message,
            footer_message=footer,
        ),
        text_content=(
            f"Hello {full_name},\n\n"
            f"{message}\n\n"
            f"{footer}"
        ),
    )

def build_otp_email_template(
    full_name: str,
    heading: str,
    message: str,
    otp: str,
) -> str:
    """Build the TaskFlow OTP email template."""

    if not is_valid_otp_format(otp):
        raise ValueError("Invalid OTP format.")

    expiration = settings.OTP_EXPIRE_MINUTES

    return f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport"
              content="width=device-width, initial-scale=1.0">
        <title>TaskFlow Verification Code</title>
    </head>

    <body style="margin:0;
                 padding:30px 15px;
                 background:#f1f5f9;
                 font-family:Arial,sans-serif;
                 color:#334155;">

        <div style="max-width:600px;
                    margin:auto;
                    background:#ffffff;
                    border-radius:12px;
                    overflow:hidden;
                    border:1px solid #e2e8f0;">

            <div style="background:#101827;
                        padding:30px;
                        text-align:center;
                        color:#ffffff;">

                <h1 style="margin:0;
                           font-size:30px;">
                    TaskFlow
                </h1>

                <p style="margin:8px 0 0;
                          color:#cbd5e1;
                          font-size:14px;">
                    Team Task &amp; Sprint Tracker
                </p>
            </div>

            <div style="padding:32px;
                        line-height:1.7;">

                <h2 style="color:#0f172a;
                           margin-top:0;">
                    {escape(heading)}
                </h2>

                <p>Hello {escape(full_name)},</p>

                <p>{escape(message)}</p>

                <div style="background:#eff6ff;
                            border:1px solid #bfdbfe;
                            border-radius:12px;
                            padding:25px 10px;
                            margin:30px 0;
                            text-align:center;">

                    <p style="margin:0;
                              font-size:12px;
                              font-weight:bold;
                              letter-spacing:2px;
                              color:#475569;">
                        YOUR VERIFICATION CODE
                    </p>

                    <p style="font-size:36px;
                              font-weight:bold;
                              letter-spacing:6px;
                              color:#2563eb;
                              margin:15px 0;">
                        {escape(otp)}
                    </p>

                    <p style="margin:0;
                              font-size:13px;
                              color:#64748b;">
                        Expires in {expiration} minutes
                    </p>
                </div>

                <div style="background:#f8fafc;
                            border-left:4px solid #2563eb;
                            padding:16px;
                            margin:25px 0;">

                    <strong style="color:#0f172a;">
                        Security Reminder
                    </strong>

                    <p style="font-size:13px;
                              margin:8px 0 0;">
                        Never share this verification code
                        with anyone. TaskFlow will never ask
                        you to disclose your OTP.
                    </p>
                </div>

                <p style="font-size:13px;
                          color:#64748b;">
                    If you did not request this code,
                    do not use or forward it.
                </p>

                <p>
                    Regards,<br>
                    <strong>TaskFlow Team</strong>
                </p>
            </div>

            <div style="background:#f8fafc;
                        padding:20px;
                        text-align:center;
                        font-size:12px;
                        color:#64748b;">

                TaskFlow | Team Task &amp; Sprint Tracker
                <br>
                This is an automated security notification.
                <br>
                Please do not reply.

            </div>
        </div>
    </body>
    </html>
    """

def send_otp_email(
    recipient: str,
    full_name: str,
    otp: str,
    purpose: EmailOtpPurpose,
) -> None:
    """Send an OTP email based on its authentication purpose."""

    if not is_valid_otp_format(otp):
        raise ValueError("Invalid OTP format.")

    if purpose == EmailOtpPurpose.EMAIL_VERIFICATION:
        subject = "TaskFlow - Verify your email address"

        heading = "Verify your email address"

        message = (
            "Thank you for registering with TaskFlow. "
            "Enter the verification code below in the "
            "application to confirm your email address."
        )

    elif purpose == EmailOtpPurpose.LOGIN:
        subject = "TaskFlow - Your login verification code"

        heading = "Verify your login"

        message = (
            "We received a request to sign in to your "
            "TaskFlow account. Enter the verification "
            "code below to complete your authentication."
        )

    elif purpose == EmailOtpPurpose.PASSWORD_RESET:
        subject = "TaskFlow - Your password reset code"

        heading = "Reset your password"

        message = (
            "We received a request to reset your "
            "TaskFlow account password. Enter the "
            "verification code below to continue "
            "the password recovery process."
        )

    elif purpose == EmailOtpPurpose.OTP_ENABLE:
        subject = "TaskFlow - Enable OTP Authentication"
        heading = "Enable Email OTP Authentication"
        message = (
            "You have requested to enable email OTP "
            "authentication for your TaskFlow account. "
            "Enter the verification code below to confirm "
            "this security change."
        )

    elif purpose == EmailOtpPurpose.OTP_DISABLE:
        subject = "TaskFlow - Disable OTP Authentication"
        heading = "Disable Email OTP Authentication"
        message = (
            "You have requested to disable email OTP "
            "authentication for your TaskFlow account. "
            "Enter the verification code below to confirm "
            "this security change. If you did not request "
            "this change, secure your account immediately."
        )

    else:
        raise ValueError("Unsupported OTP purpose.")

    expiration = settings.OTP_EXPIRE_MINUTES

    text_content = (
        f"Hello {full_name},\n\n"
        f"{message}\n\n"
        f"Your verification code: {otp}\n\n"
        f"This code expires in {expiration} minutes.\n\n"
        "Never share this verification code with anyone.\n"
        "If you did not request this code, "
        "do not use or forward it.\n\n"
        "Regards,\n"
        "TaskFlow Team"
    )

    send_email(
        recipient=recipient,
        subject=subject,
        html_content=build_otp_email_template(
            full_name=full_name,
            heading=heading,
            message=message,
            otp=otp,
        ),
        text_content=text_content,
    )