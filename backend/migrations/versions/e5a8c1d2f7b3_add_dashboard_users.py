"""add dashboard_users for super-admin dashboard login

Revision ID: e5a8c1d2f7b3
Revises: d4f7ab03c6e9
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa

revision = "e5a8c1d2f7b3"
down_revision = "d4f7ab03c6e9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "dashboard_users",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=True),
        sa.Column("role", sa.String(length=20), nullable=False, server_default="super_admin"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email", name="uq_dashboard_users_email"),
    )
    op.create_index("ix_dashboard_users_email", "dashboard_users", ["email"])
    op.create_index("ix_dashboard_users_id", "dashboard_users", ["id"])


def downgrade() -> None:
    op.drop_table("dashboard_users")
