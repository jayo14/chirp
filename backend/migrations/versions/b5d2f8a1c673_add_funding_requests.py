"""add funding requests

Revision ID: b5d2f8a1c673
Revises: a9c4e7d2b815
"""
import sqlalchemy as sa
from alembic import op

revision = "b5d2f8a1c673"
down_revision = "a9c4e7d2b815"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "funding_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reference", sa.String(64), nullable=False),
        sa.Column("student", sa.String(128), nullable=False),
        sa.Column("chat_jid", sa.String(128), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(10), nullable=False),
    )
    op.create_index("ix_funding_requests_reference", "funding_requests", ["reference"], unique=True)
    op.create_index("ix_funding_requests_student", "funding_requests", ["student"])


def downgrade() -> None:
    op.drop_table("funding_requests")
