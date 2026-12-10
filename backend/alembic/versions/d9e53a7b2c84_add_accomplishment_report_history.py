"""Add accomplishment report history.

Revision ID: d9e53a7b2c84
Revises: c8d42f6a9b71
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

# Revision identifiers
revision = "d9e53a7b2c84"
down_revision = "c8d42f6a9b71"
branch_labels = None
depends_on = None


report_status = postgresql.ENUM(
    "DRAFT",
    "FINALIZED",
    name="accomplishment_report_status",
    create_type=False,
)


def upgrade() -> None:
    # Create PostgreSQL enum
    report_status.create(op.get_bind(), checkfirst=True)

    # Create accomplishment reports table
    op.create_table(
        "accomplishment_reports",
        sa.Column(
            "id",
            sa.UUID(),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.UUID(),
            nullable=False,
        ),
        sa.Column(
            "start_date",
            sa.Date(),
            nullable=False,
        ),
        sa.Column(
            "end_date",
            sa.Date(),
            nullable=False,
        ),
        sa.Column(
            "full_name",
            sa.String(length=150),
            nullable=False,
        ),
        sa.Column(
            "position",
            sa.String(length=150),
            nullable=True,
        ),
        sa.Column(
            "office",
            sa.String(length=255),
            nullable=True,
        ),
        sa.Column(
            "division",
            sa.String(length=150),
            nullable=True,
        ),
        sa.Column(
            "approver_name",
            sa.String(length=150),
            nullable=True,
        ),
        sa.Column(
            "approver_position",
            sa.String(length=150),
            nullable=True,
        ),
        sa.Column(
            "submitted_date",
            sa.Date(),
            nullable=True,
        ),
        sa.Column(
            "approved_date",
            sa.Date(),
            nullable=True,
        ),
        sa.Column(
            "status",
            report_status,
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
        sa.Column(
            "finalized_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="RESTRICT",
        ),
        sa.CheckConstraint(
            "end_date >= start_date",
            name="ck_accomplishment_reports_date_range",
        ),
    )

    # Create report indexes
    op.create_index(
        "ix_accomplishment_reports_user_id",
        "accomplishment_reports",
        ["user_id"],
        unique=False,
    )

    op.create_index(
        "ix_accomplishment_reports_status",
        "accomplishment_reports",
        ["status"],
        unique=False,
    )

    op.create_index(
        "ix_accomplishment_reports_user_period",
        "accomplishment_reports",
        ["user_id", "start_date", "end_date"],
        unique=False,
    )

    # Create accomplishment report items table
    op.create_table(
        "accomplishment_report_items",
        sa.Column(
            "id",
            sa.UUID(),
            nullable=False,
        ),
        sa.Column(
            "report_id",
            sa.UUID(),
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
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(
            ["report_id"],
            ["accomplishment_reports.id"],
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint(
            "report_id",
            "sort_order",
            name="uq_accomplishment_report_items_order",
        ),
        sa.CheckConstraint(
            "sort_order >= 0",
            name="ck_accomplishment_report_items_sort_order",
        ),
    )

    op.create_index(
        "ix_accomplishment_report_items_report_id",
        "accomplishment_report_items",
        ["report_id"],
        unique=False,
    )


def downgrade() -> None:
    # Remove report items first
    op.drop_index(
        "ix_accomplishment_report_items_report_id",
        table_name="accomplishment_report_items",
    )

    op.drop_table("accomplishment_report_items")

    # Remove report indexes
    op.drop_index(
        "ix_accomplishment_reports_user_period",
        table_name="accomplishment_reports",
    )

    op.drop_index(
        "ix_accomplishment_reports_status",
        table_name="accomplishment_reports",
    )

    op.drop_index(
        "ix_accomplishment_reports_user_id",
        table_name="accomplishment_reports",
    )

    # Remove reports table
    op.drop_table("accomplishment_reports")

    # Remove PostgreSQL enum
    report_status.drop(op.get_bind(), checkfirst=True)