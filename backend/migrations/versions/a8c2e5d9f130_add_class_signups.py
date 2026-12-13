"""add class_signups for the public onboarding flow

Revision ID: a8c2e5d9f130
Revises: f7b9d3e4a1c8
Create Date: 2026-12-13
"""
from alembic import op
import sqlalchemy as sa

revision = "a8c2e5d9f130"
down_revision = "f7b9d3e4a1c8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "class_signups",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("rep_name", sa.String(length=120), nullable=False),
        sa.Column("rep_phone", sa.String(length=20), nullable=False),
        sa.Column("rep_email", sa.String(length=254), nullable=True),
        sa.Column("school", sa.String(length=160), nullable=False),
        sa.Column("class_name", sa.String(length=160), nullable=False),
        sa.Column("class_size", sa.Integer(), nullable=True),
        sa.Column("status", sa.String(length=12), nullable=False),
        sa.Column("link_code", sa.String(length=16), nullable=False),
        sa.Column("code_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status_token_hash", sa.String(length=64), nullable=False),
        sa.Column("ip_hash", sa.String(length=64), nullable=True),
        sa.Column("group_jid", sa.String(length=64), nullable=True),
        sa.Column("linked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("trial_ends_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resource_id", sa.String(length=36), nullable=True),
        sa.Column("subscription_id", sa.String(length=36), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("link_code", name="uq_class_signups_link_code"),
    )
    for col in ("id", "rep_phone", "status", "ip_hash"):
        op.create_index(f"ix_class_signups_{col}", "class_signups", [col])


def downgrade() -> None:
    op.drop_table("class_signups")
