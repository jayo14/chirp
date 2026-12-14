"""remember the last message announcing an assignment

Revision ID: c1e7a4b8d205
Revises: b9d3f6a2c471
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa

revision = "c1e7a4b8d205"
down_revision = "b9d3f6a2c471"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("assignments", sa.Column("last_announced_message_id", sa.String(length=100), nullable=True))
    op.add_column("assignments", sa.Column("last_announced_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("assignments", "last_announced_at")
    op.drop_column("assignments", "last_announced_message_id")
