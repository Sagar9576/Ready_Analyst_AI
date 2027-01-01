"""Add multi_dataset_workspaces table for separate vs combined multi-dataset analysis.

Revision ID: 0004_multi_dataset_workspaces
Revises: 0003_feedback_priority
Create Date: 2027-01-01
"""

from alembic import op
import sqlalchemy as sa


revision = "0004_multi_dataset_workspaces"
down_revision = "0003_feedback_priority"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "multi_dataset_workspaces" not in inspector.get_table_names():
        op.create_table(
            "multi_dataset_workspaces",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False),
            sa.Column("name", sa.String(length=255), nullable=False),
            sa.Column("mode", sa.String(length=32), nullable=False, server_default="pending"),
            sa.Column("source_dataset_ids", sa.JSON(), nullable=False),
            sa.Column(
                "combined_dataset_id",
                sa.String(length=36),
                sa.ForeignKey("datasets.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("join_config", sa.JSON(), nullable=True),
            sa.Column("analysis_links", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_multi_dataset_workspaces_user_id", "multi_dataset_workspaces", ["user_id"])
        op.create_index(
            "ix_multi_dataset_workspaces_combined_dataset_id",
            "multi_dataset_workspaces",
            ["combined_dataset_id"],
        )
        op.create_index("ix_multi_dataset_workspaces_created_at", "multi_dataset_workspaces", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "multi_dataset_workspaces" in inspector.get_table_names():
        op.drop_table("multi_dataset_workspaces")
