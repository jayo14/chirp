"""add encrypted gateway_auth_files

Revision ID: b9d3f6a2c471
Revises: a8c2e5d9f130
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa

revision = "b9d3f6a2c471"
down_revision = "a8c2e5d9f130"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "gateway_auth_files",
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("value", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("name"),
    )


def downgrade() -> None:
    op.drop_table("gateway_auth_files")
