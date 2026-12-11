"""add dashboard login guard and revoked sessions

Revision ID: b2d5f81c3a47
Revises: a1c4e7d90b32
Create Date: 2026-12-11
"""
from alembic import op
import sqlalchemy as sa

revision = "b2d5f81c3a47"
down_revision = "a1c4e7d90b32"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "login_guard_entries",
        sa.Column("key", sa.String(length=128), nullable=False),
        sa.Column("failures", sa.Integer(), nullable=False),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_table(
        "revoked_sessions",
        sa.Column("session_id", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("session_id"),
    )
    op.create_index("ix_revoked_sessions_expires_at", "revoked_sessions", ["expires_at"])


def downgrade() -> None:
    op.drop_table("revoked_sessions")
    op.drop_table("login_guard_entries")
