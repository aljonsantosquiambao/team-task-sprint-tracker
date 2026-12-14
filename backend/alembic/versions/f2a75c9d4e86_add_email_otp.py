"""Add email OTP authentication.

Revision ID: f2a75c9d4e86
Revises: e1f64b8c3d95
Create Date: 2026-12-10
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# Revision identifiers
revision: str = "f2a75c9d4e86"
down_revision: str | None = "e1f64b8c3d95"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Add optional email OTP login configuration
    op.add_column(
        "users",
        sa.Column(
            "is_email_otp_enabled",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
    )

    # Create PostgreSQL enum
    email_otp_purpose = postgresql.ENUM(
        "EMAIL_VERIFICATION",
        "LOGIN",
        "PASSWORD_RESET",
        name="email_otp_purpose",
        create_type=False,
    )

    email_otp_purpose.create(
        op.get_bind(),
        checkfirst=True,
    )

    # Create email OTP table
    op.create_table(
        "email_otps",
        sa.Column(
            "id",
            sa.Uuid(),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Uuid(),
            nullable=False,
        ),
        sa.Column(
            "purpose",
            email_otp_purpose,
            nullable=False,
        ),
        sa.Column(
            "otp_hash",
            sa.String(length=64),
            nullable=False,
        ),
        sa.Column(
            "attempt_count",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
        sa.Column(
            "token_version",
            sa.Integer(),
            nullable=False,
        ),
        sa.Column(
            "expires_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.Column(
            "used_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
        sa.Column(
            "invalidated_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(
            "attempt_count >= 0",
            name="ck_email_otps_attempt_count",
        ),
        sa.CheckConstraint(
            "token_version >= 0",
            name="ck_email_otps_token_version",
        ),
    )

    # Create indexes
    op.create_index(
        "ix_email_otps_user_id",
        "email_otps",
        ["user_id"],
        unique=False,
    )

    op.create_index(
        "ix_email_otps_expires_at",
        "email_otps",
        ["expires_at"],
        unique=False,
    )

    op.create_index(
        "ix_email_otps_user_purpose_created",
        "email_otps",
        ["user_id", "purpose", "created_at"],
        unique=False,
    )


def downgrade() -> None:
    # Remove indexes
    op.drop_index(
        "ix_email_otps_user_purpose_created",
        table_name="email_otps",
    )

    op.drop_index(
        "ix_email_otps_expires_at",
        table_name="email_otps",
    )

    op.drop_index(
        "ix_email_otps_user_id",
        table_name="email_otps",
    )

    # Remove OTP table
    op.drop_table("email_otps")

    # Remove PostgreSQL enum
    email_otp_purpose = postgresql.ENUM(
        "EMAIL_VERIFICATION",
        "LOGIN",
        "PASSWORD_RESET",
        name="email_otp_purpose",
        create_type=False,
    )

    email_otp_purpose.drop(
        op.get_bind(),
        checkfirst=True,
    )

    # Remove OTP login configuration
    op.drop_column(
        "users",
        "is_email_otp_enabled",
    )