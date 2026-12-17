"""add task attachments table

Revision ID: cba1ce40797f
Revises: b4c97e2a8f61
Create Date: 2026-12-16 07:10:20.364288

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# Revision identifiers, used by Alembic.
revision: str = "cba1ce40797f"
down_revision: str | Sequence[str] | None = "b4c97e2a8f61"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create the task attachments table."""

    op.create_table(
        "task_attachments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("task_id", sa.Uuid(), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), nullable=False),
        sa.Column("file_name", sa.String(length=255), nullable=False),
        sa.Column("storage_key", sa.String(length=500), nullable=False),
        sa.Column("storage_provider", sa.String(length=30), nullable=False),
        sa.Column("content_type", sa.String(length=100), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("caption", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
        ),
        sa.CheckConstraint(
            "storage_provider IN ('local', 'r2')",
            name="ck_task_attachments_storage_provider",
        ),
        sa.CheckConstraint(
            "file_size > 0",
            name="ck_task_attachments_file_size_positive",
        ),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["tasks.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storage_key"),
    )

    op.create_index(
        op.f("ix_task_attachments_task_id"),
        "task_attachments",
        ["task_id"],
        unique=False,
    )

    op.create_index(
        op.f("ix_task_attachments_uploaded_by"),
        "task_attachments",
        ["uploaded_by"],
        unique=False,
    )


def downgrade() -> None:
    """Remove the task attachments table."""

    op.drop_index(
        op.f("ix_task_attachments_uploaded_by"),
        table_name="task_attachments",
    )

    op.drop_index(
        op.f("ix_task_attachments_task_id"),
        table_name="task_attachments",
    )

    op.drop_table("task_attachments")