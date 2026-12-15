
"""Add multiple task descriptions.

Revision ID: b4c97e2a8f61
Revises: a3b86d1e9f72
Create Date: 2026-12-14
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4c97e2a8f61"
down_revision: str | None = "a3b86d1e9f72"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Create the task descriptions table.
    op.create_table(
        "task_descriptions",
        sa.Column(
            "id",
            sa.Uuid(),
            nullable=False,
        ),
        sa.Column(
            "task_id",
            sa.Uuid(),
            nullable=False,
        ),
        sa.Column(
            "description",
            sa.Text(),
            nullable=False,
        ),
        sa.Column(
            "sort_order",
            sa.Integer(),
            nullable=False,
        ),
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
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["tasks.id"],
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "task_id",
            "sort_order",
            name="uq_task_descriptions_order",
        ),
        sa.CheckConstraint(
            "sort_order >= 0",
            name="ck_task_descriptions_sort_order",
        ),
    )

    # Create an index for task description lookups.
    op.create_index(
        "ix_task_descriptions_task_id",
        "task_descriptions",
        ["task_id"],
        unique=False,
    )

    # Preserve existing task descriptions.
    # Each existing description becomes the first
    # description entry of its associated task.
    op.execute(
        """
        INSERT INTO task_descriptions (
            id,
            task_id,
            description,
            sort_order,
            created_at,
            updated_at
        )
        SELECT
            gen_random_uuid(),
            id,
            description,
            0,
            created_at,
            updated_at
        FROM tasks
        WHERE description IS NOT NULL
        """
    )


def downgrade() -> None:
    # Preserve multiple descriptions in the legacy column
    # before removing the task descriptions table.
    op.execute(
        """
        UPDATE tasks AS t
        SET description = d.combined_description
        FROM (
            SELECT
                task_id,
                string_agg(
                    description,
                    chr(10),
                    ORDER BY sort_order
                ) AS combined_description
            FROM task_descriptions
            GROUP BY task_id
        ) AS d
        WHERE t.id = d.task_id
        """
    )

    op.drop_index(
        "ix_task_descriptions_task_id",
        table_name="task_descriptions",
    )

    op.drop_table("task_descriptions")
