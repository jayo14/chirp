"""add print requests

Revision ID: a9c4e7d2b815
Revises: f3a8d1b6c2e4
"""
import sqlalchemy as sa
from alembic import op

revision = "a9c4e7d2b815"
down_revision = "f3a8d1b6c2e4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "print_requests",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("code", sa.String(8), nullable=False),
        sa.Column("student", sa.String(128), nullable=False),
        sa.Column("chat_jid", sa.String(128), nullable=False),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("mime_type", sa.String(100)),
        sa.Column("storage_path", sa.String(500), nullable=False),
        sa.Column("pages", sa.Integer()),
        sa.Column("copies", sa.Integer(), nullable=False),
        sa.Column("price_minor", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("note", sa.Text()),
    )
    op.create_index("ix_print_requests_code", "print_requests", ["code"], unique=True)
    op.create_index("ix_print_requests_student", "print_requests", ["student"])
    op.create_index("ix_print_requests_status", "print_requests", ["status"])


def downgrade() -> None:
    op.drop_table("print_requests")
