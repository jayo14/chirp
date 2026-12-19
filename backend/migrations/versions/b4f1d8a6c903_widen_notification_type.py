"""widen scheduled_notifications.notification_type, too short for ASSIGNMENT_PUBLICATION

Revision ID: b4f1d8a6c903
Revises: a9e4c7b2d618
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "b4f1d8a6c903"
down_revision = "a9e4c7b2d618"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("scheduled_notifications") as batch:
        batch.alter_column("notification_type", type_=sa.String(length=32), existing_type=sa.String(length=17), existing_nullable=False)


def downgrade() -> None:
    # Left wide on purpose: narrowing would fail on rows that already hold the longer name.
    pass
