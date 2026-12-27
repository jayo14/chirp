"""add assignment drafts

Revision ID: e2b7c9a14f60
Revises: b4f1d8a6c903
"""
import sqlalchemy as sa
from alembic import op

revision = "e2b7c9a14f60"
down_revision = "b4f1d8a6c903"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "assignment_drafts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("assignment_id", sa.String(36), sa.ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("source_hash", sa.String(64), nullable=False),
        sa.Column("requested_by", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("assignment_drafts")
