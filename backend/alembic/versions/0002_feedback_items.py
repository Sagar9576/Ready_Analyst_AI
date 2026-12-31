"""Add feedback_items table for Feedback & Feature Request Centre.

Revision ID: 0002_feedback_items
Revises: 0001_initial_schema
Create Date: 2026-12-31
"""

from alembic import op
import sqlalchemy as sa


revision = "0002_feedback_items"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "feedback_items" not in inspector.get_table_names():
        op.create_table(
            "feedback_items",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False, index=True),
            sa.Column("category", sa.String(length=32), nullable=False, index=True),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("page_reference", sa.String(length=128), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="submitted", index=True),
            sa.Column("screenshot_path", sa.String(length=1024), nullable=True),
            sa.Column("screenshot_filename", sa.String(length=255), nullable=True),
            sa.Column("internal_notes", sa.Text(), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, index=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "feedback_items" in inspector.get_table_names():
        op.drop_table("feedback_items")
