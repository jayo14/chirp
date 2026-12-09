"""record AI usage metadata

Revision ID: 9d6c3f17b281
Revises: 4c7b2d191a04
Create Date: 2026-12-09
"""
from alembic import op
import sqlalchemy as sa

revision = "9d6c3f17b281"
down_revision = "4c7b2d191a04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "ai_usage_logs",
        sa.Column("provider", sa.String(length=80), nullable=False),
        sa.Column("model", sa.String(length=160), nullable=False),
        sa.Column("feature", sa.String(length=80), nullable=False),
        sa.Column("success", sa.Boolean(), nullable=False),
        sa.Column("input_tokens", sa.BigInteger(), nullable=True),
        sa.Column("output_tokens", sa.BigInteger(), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("cost_micros", sa.BigInteger(), nullable=True),
        sa.Column("cost_currency", sa.String(length=12), nullable=True),
        sa.Column("pricing_version", sa.Integer(), nullable=True),
        sa.Column("prompt_version", sa.Integer(), nullable=True),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ai_usage_created_at", "ai_usage_logs", ["created_at"])
    op.create_index("ix_ai_usage_provider_model", "ai_usage_logs", ["provider", "model"])
    op.create_index("ix_ai_usage_feature", "ai_usage_logs", ["feature"])


def downgrade() -> None:
    op.drop_index("ix_ai_usage_feature", table_name="ai_usage_logs")
    op.drop_index("ix_ai_usage_provider_model", table_name="ai_usage_logs")
    op.drop_index("ix_ai_usage_created_at", table_name="ai_usage_logs")
    op.drop_table("ai_usage_logs")
