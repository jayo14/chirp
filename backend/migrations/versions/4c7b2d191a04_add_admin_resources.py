"""add persisted records for admin operational domains

Revision ID: 4c7b2d191a04
Revises: 2b1a4b7e91c2
Create Date: 2026-12-09
"""
from alembic import op
import sqlalchemy as sa

revision = "4c7b2d191a04"
down_revision = "2b1a4b7e91c2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "admin_resources",
        sa.Column("kind", sa.String(length=48), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("status", sa.String(length=48), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("data", sa.JSON(), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_admin_resources_kind", "admin_resources", ["kind"])
    op.create_index("ix_admin_resources_kind_updated", "admin_resources", ["kind", "updated_at"])
    op.create_index("ix_admin_resources_kind_status", "admin_resources", ["kind", "status"])


def downgrade() -> None:
    op.drop_index("ix_admin_resources_kind_status", table_name="admin_resources")
    op.drop_index("ix_admin_resources_kind_updated", table_name="admin_resources")
    op.drop_index("ix_admin_resources_kind", table_name="admin_resources")
    op.drop_table("admin_resources")
