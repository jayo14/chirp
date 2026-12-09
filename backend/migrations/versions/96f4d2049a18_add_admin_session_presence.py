"""track authenticated dashboard sessions

Revision ID: 96f4d2049a18
Revises: 5a87c22f1d90
Create Date: 2026-12-09
"""
from alembic import op
import sqlalchemy as sa

revision = "96f4d2049a18"
down_revision = "5a87c22f1d90"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "admin_presence",
        sa.Column("session_hash", sa.String(length=64), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("session_hash"),
    )
    op.create_index("ix_admin_presence_last_seen_at", "admin_presence", ["last_seen_at"])


def downgrade() -> None:
    op.drop_index("ix_admin_presence_last_seen_at", table_name="admin_presence")
    op.drop_table("admin_presence")
