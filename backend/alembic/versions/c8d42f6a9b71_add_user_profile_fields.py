
"""Add user profile fields.

Revision ID: c8d42f6a9b71
Revises: a7c91e2b4d60
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c8d42f6a9b71"
down_revision: str | None = "a7c91e2b4d60"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add optional user profile fields."""

    op.add_column(
        "users",
        sa.Column(
            "division",
            sa.String(length=150),
            nullable=True,
        ),
    )

    op.add_column(
        "users",
        sa.Column(
            "default_approver_name",
            sa.String(length=150),
            nullable=True,
        ),
    )

    op.add_column(
        "users",
        sa.Column(
            "default_approver_position",
            sa.String(length=150),
            nullable=True,
        ),
    )


def downgrade() -> None:
    """Remove optional user profile fields."""

    op.drop_column("users", "default_approver_position")
    op.drop_column("users", "default_approver_name")
    op.drop_column("users", "division")
