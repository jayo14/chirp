"""add interval_minutes to agent workflows for scheduled runs

Revision ID: d4f7ab03c6e9
Revises: c3e6a92d4b58
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa

revision = "d4f7ab03c6e9"
down_revision = "c3e6a92d4b58"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("agent_workflows", sa.Column("interval_minutes", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("agent_workflows", "interval_minutes")
