"""Add priority column to feedback_items for admin triage.

Revision ID: 0003_feedback_priority
Revises: 0002_feedback_items
Create Date: 2027-01-01
"""

from alembic import op
import sqlalchemy as sa


revision = "0003_feedback_priority"
down_revision = "0002_feedback_items"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "feedback_items" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("feedback_items")}
        if "priority" not in cols:
            op.add_column(
                "feedback_items",
                sa.Column("priority", sa.String(length=16), nullable=False, server_default="medium"),
            )
            op.create_index("ix_feedback_items_priority", "feedback_items", ["priority"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "feedback_items" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("feedback_items")}
        if "priority" in cols:
            op.drop_index("ix_feedback_items_priority", table_name="feedback_items")
            op.drop_column("feedback_items", "priority")
