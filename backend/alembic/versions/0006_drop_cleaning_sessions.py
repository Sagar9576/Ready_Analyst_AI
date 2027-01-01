"""Drop cleaning_sessions table after removal of Manual Data Cleaning feature.

Revision ID: 0006_drop_cleaning_sessions
Revises: 0005_cleaning_sessions
Create Date: 2027-01-01
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0006_drop_cleaning_sessions"
down_revision: Union[str, None] = "0005_cleaning_sessions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "cleaning_sessions" in inspector.get_table_names():
        existing_indexes = {idx["name"] for idx in inspector.get_indexes("cleaning_sessions")}
        if "ix_cleaning_sessions_dataset_id" in existing_indexes:
            op.drop_index("ix_cleaning_sessions_dataset_id", table_name="cleaning_sessions")
        if "ix_cleaning_sessions_user_id" in existing_indexes:
            op.drop_index("ix_cleaning_sessions_user_id", table_name="cleaning_sessions")
        op.drop_table("cleaning_sessions")


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "cleaning_sessions" not in inspector.get_table_names():
        op.create_table(
            "cleaning_sessions",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False),
            sa.Column(
                "dataset_id",
                sa.String(length=36),
                sa.ForeignKey("datasets.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("mode", sa.String(length=32), nullable=False, server_default="automatic"),
            sa.Column("working_path", sa.String(length=1024), nullable=True),
            sa.Column("operations", sa.JSON(), nullable=False),
            sa.Column("cursor", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("saved_configs", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_cleaning_sessions_user_id", "cleaning_sessions", ["user_id"])
        op.create_index("ix_cleaning_sessions_dataset_id", "cleaning_sessions", ["dataset_id"])
