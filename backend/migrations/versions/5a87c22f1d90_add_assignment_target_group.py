"""store the WhatsApp destination on assignments

Revision ID: 5a87c22f1d90
Revises: 88a7a3ca58d4
Create Date: 2026-12-09
"""
from alembic import op
import sqlalchemy as sa

revision = "5a87c22f1d90"
down_revision = "88a7a3ca58d4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("assignments", sa.Column("target_group_jid", sa.String(length=128), nullable=True))
    op.create_index("ix_assignments_target_group_jid", "assignments", ["target_group_jid"])


def downgrade() -> None:
    op.drop_index("ix_assignments_target_group_jid", table_name="assignments")
    op.drop_column("assignments", "target_group_jid")
