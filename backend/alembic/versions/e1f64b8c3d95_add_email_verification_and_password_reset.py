"""Add email verification and password reset.

Revision ID: e1f64b8c3d95
Revises: d9e53a7b2c84
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "e1f64b8c3d95"
down_revision = "d9e53a7b2c84"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add email verification fields
    op.add_column(
        "users",
        sa.Column(
            "is_email_verified",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
    )

    op.add_column(
        "users",
        sa.Column(
            "email_verified_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )

    # Add password security fields
    op.add_column(
        "users",
        sa.Column(
            "password_changed_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )

    op.add_column(
        "users",
        sa.Column(
            "token_version",
            sa.Integer(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )

    # Create authentication token enum
    auth_token_type = postgresql.ENUM(
        "EMAIL_VERIFICATION",
        "PASSWORD_RESET",
        name="auth_token_type",
        create_type=False,
    )

    auth_token_type.create(
        op.get_bind(),
        checkfirst=True,
    )

    # Create authentication tokens table
    op.create_table(
        "auth_tokens",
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
            "token_hash",
            sa.String(length=64),
            nullable=False,
        ),
        sa.Column(
            "token_type",
            auth_token_type,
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
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    # Create indexes
    op.create_index(
        "ix_auth_tokens_user_id",
        "auth_tokens",
        ["user_id"],
        unique=False,
    )

    op.create_index(
        "ix_auth_tokens_token_hash",
        "auth_tokens",
        ["token_hash"],
        unique=True,
    )

    op.create_index(
        "ix_auth_tokens_expires_at",
        "auth_tokens",
        ["expires_at"],
        unique=False,
    )

    op.create_index(
        "ix_auth_tokens_user_type",
        "auth_tokens",
        ["user_id", "token_type"],
        unique=False,
    )


def downgrade() -> None:
    # Remove authentication token indexes
    op.drop_index(
        "ix_auth_tokens_user_type",
        table_name="auth_tokens",
    )

    op.drop_index(
        "ix_auth_tokens_expires_at",
        table_name="auth_tokens",
    )

    op.drop_index(
        "ix_auth_tokens_token_hash",
        table_name="auth_tokens",
    )

    op.drop_index(
        "ix_auth_tokens_user_id",
        table_name="auth_tokens",
    )

    # Remove authentication tokens table
    op.drop_table("auth_tokens")

    # Remove authentication token enum
    auth_token_type = postgresql.ENUM(
        "EMAIL_VERIFICATION",
        "PASSWORD_RESET",
        name="auth_token_type",
        create_type=False,
    )

    auth_token_type.drop(
        op.get_bind(),
        checkfirst=True,
    )

    # Remove user authentication fields
    op.drop_column("users", "token_version")
    op.drop_column("users", "password_changed_at")
    op.drop_column("users", "email_verified_at")
    op.drop_column("users", "is_email_verified")