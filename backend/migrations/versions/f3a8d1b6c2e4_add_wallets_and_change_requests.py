"""add student wallet ledger and change requests

Revision ID: f3a8d1b6c2e4
Revises: e2b7c9a14f60
"""
import sqlalchemy as sa
from alembic import op

revision = "f3a8d1b6c2e4"
down_revision = "e2b7c9a14f60"
branch_labels = None
depends_on = None


def _base():
    return [
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    op.create_table("wallet_entries", *_base(),
        sa.Column("student", sa.String(128), nullable=False),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("assignment_id", sa.String(36), sa.ForeignKey("assignments.id", ondelete="SET NULL")),
        sa.Column("reference", sa.String(200), nullable=False, unique=True),
        sa.Column("note", sa.String(500)),
        sa.Column("created_by", sa.String(255), nullable=False))
    op.create_index("ix_wallet_entries_student", "wallet_entries", ["student"])
    op.create_table("change_requests", *_base(),
        sa.Column("assignment_id", sa.String(36), sa.ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("new_deadline", sa.DateTime(timezone=True)),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("requested_by", sa.String(128), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("decided_by", sa.String(128)))
    op.create_index("ix_change_requests_assignment_id", "change_requests", ["assignment_id"])


def downgrade() -> None:
    op.drop_table("change_requests")
    op.drop_table("wallet_entries")
