"""add shared database rate limit counters

Revision ID: 88a7a3ca58d4
Revises: 9d6c3f17b281
Create Date: 2026-12-09
"""
from alembic import op
import sqlalchemy as sa

revision = "88a7a3ca58d4"
down_revision = "9d6c3f17b281"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rate_limit_counters",
        sa.Column("scope_key", sa.String(length=128), nullable=False),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.BigInteger(), nullable=False),
        sa.PrimaryKeyConstraint("scope_key"),
    )


def downgrade() -> None:
    op.drop_table("rate_limit_counters")
