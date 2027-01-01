"""Create dataset_file_blobs table for persistent dataset file hydration across ephemeral restarts.

Revision ID: 0007_dataset_file_blobs
Revises: 0006_drop_cleaning_sessions
Create Date: 2027-01-01
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0007_dataset_file_blobs"
down_revision: Union[str, None] = "0006_drop_cleaning_sessions"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "dataset_file_blobs" not in inspector.get_table_names():
        op.create_table(
            "dataset_file_blobs",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column(
                "dataset_id",
                sa.String(length=36),
                sa.ForeignKey("datasets.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("version", sa.String(length=16), nullable=False),
            sa.Column("file_type", sa.String(length=32), nullable=False, server_default="csv"),
            sa.Column("compressed_data", sa.LargeBinary(), nullable=False),
            sa.Column("original_size_bytes", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("dataset_id", "version", name="uq_dataset_file_blobs_dataset_version"),
        )
        op.create_index("ix_dataset_file_blobs_dataset_id", "dataset_file_blobs", ["dataset_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "dataset_file_blobs" in inspector.get_table_names():
        existing_indexes = {idx["name"] for idx in inspector.get_indexes("dataset_file_blobs")}
        if "ix_dataset_file_blobs_dataset_id" in existing_indexes:
            op.drop_index("ix_dataset_file_blobs_dataset_id", table_name="dataset_file_blobs")
        op.drop_table("dataset_file_blobs")
