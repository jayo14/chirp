"""record why an AI call failed and which message it was for

Revision ID: d7a2c9e4b813
Revises: c1e7a4b8d205
Create Date: 2026-12-14
"""
from alembic import op
import sqlalchemy as sa

revision = "d7a2c9e4b813"
down_revision = "c1e7a4b8d205"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("ai_usage_logs") as batch:
        batch.add_column(sa.Column("error_category", sa.String(40), nullable=True))
        batch.add_column(sa.Column("error_message", sa.String(400), nullable=True))
        batch.add_column(sa.Column("http_status", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("attempts", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("message_id", sa.String(100), nullable=True))
        batch.add_column(sa.Column("prompt_chars", sa.Integer(), nullable=True))
        batch.create_index("ix_ai_usage_error_category", ["error_category"])
        batch.create_index("ix_ai_usage_message_id", ["message_id"])


def downgrade() -> None:
    with op.batch_alter_table("ai_usage_logs") as batch:
        batch.drop_index("ix_ai_usage_message_id")
        batch.drop_index("ix_ai_usage_error_category")
        for column in ("prompt_chars", "message_id", "attempts", "http_status", "error_message", "error_category"):
            batch.drop_column(column)
