"""widen notification_type and align id indexes with models

Revision ID: a3c91e5d7b42
Revises: 96f4d2049a18
Create Date: 2026-12-11 15:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "a3c91e5d7b42"
down_revision = "96f4d2049a18"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 'ASSIGNMENT_PUBLICATION' is 22 characters; the original VARCHAR(17) rejects it on PostgreSQL.
    with op.batch_alter_table("scheduled_notifications") as batch:
        batch.alter_column(
            "notification_type",
            existing_type=sa.String(length=17),
            type_=sa.String(length=22),
            existing_nullable=False,
        )
    op.create_index(op.f("ix_admin_resources_id"), "admin_resources", ["id"], unique=False)
    op.create_index(op.f("ix_ai_usage_logs_id"), "ai_usage_logs", ["id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_ai_usage_logs_id"), table_name="ai_usage_logs")
    op.drop_index(op.f("ix_admin_resources_id"), table_name="admin_resources")
    with op.batch_alter_table("scheduled_notifications") as batch:
        batch.alter_column(
            "notification_type",
            existing_type=sa.String(length=22),
            type_=sa.String(length=17),
            existing_nullable=False,
        )
