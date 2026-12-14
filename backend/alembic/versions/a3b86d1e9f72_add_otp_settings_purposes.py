"""Add OTP settings purposes.

Revision ID: a3b86d1e9f72
Revises: f2a75c9d4e86
"""

from alembic import op

# Revision identifiers, used by Alembic.
revision = "a3b86d1e9f72"
down_revision = "f2a75c9d4e86"
branch_labels = None
depends_on = None


def upgrade() -> None:
    """Add email OTP authentication settings purposes."""

    op.execute(
        "ALTER TYPE email_otp_purpose "
        "ADD VALUE IF NOT EXISTS 'OTP_ENABLE'"
    )

    op.execute(
        "ALTER TYPE email_otp_purpose "
        "ADD VALUE IF NOT EXISTS 'OTP_DISABLE'"
    )


def downgrade() -> None:
    """Prevent unsafe removal of PostgreSQL enum values."""

    raise NotImplementedError(
        "Removing OTP settings enum values requires "
        "a dedicated PostgreSQL enum migration."
    )