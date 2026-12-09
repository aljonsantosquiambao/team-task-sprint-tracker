"""add accomplishment report fields

Revision ID: a7c91e2b4d60
Revises: bb24d3afd7a1
Create Date: 2026-12-09

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# Revision identifiers, used by Alembic.
revision: str = "a7c91e2b4d60"
down_revision: str | Sequence[str] | None = "bb24d3afd7a1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add accomplishment report fields."""

    # Add employee position.
    op.add_column(
        "users",
        sa.Column(
            "position",
            sa.String(length=150),
            nullable=True,
        ),
    )

    # Add employee office or division.
    op.add_column(
        "users",
        sa.Column(
            "office",
            sa.String(length=255),
            nullable=True,
        ),
    )

    # Add actual task completion timestamp.
    op.add_column(
        "tasks",
        sa.Column(
            "completed_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )

    # Improve accomplishment report date-range queries.
    op.create_index(
        op.f("ix_tasks_completed_at"),
        "tasks",
        ["completed_at"],
        unique=False,
    )


def downgrade() -> None:
    """Remove accomplishment report fields."""

    op.drop_index(
        op.f("ix_tasks_completed_at"),
        table_name="tasks",
    )

    op.drop_column("tasks", "completed_at")
    op.drop_column("users", "office")
    op.drop_column("users", "position")
