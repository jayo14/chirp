"""add partners, billing, subscriptions and agent workflow tables

Revision ID: c3e6a92d4b58
Revises: b2d5f81c3a47
Create Date: 2026-12-11
"""
from alembic import op
import sqlalchemy as sa

revision = "c3e6a92d4b58"
down_revision = "b2d5f81c3a47"
branch_labels = None
depends_on = None


def _base():
    return [
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    ]


def upgrade() -> None:
    op.create_table("partners", *_base(),
        sa.Column("name", sa.String(200), nullable=False), sa.Column("contact_name", sa.String(200)),
        sa.Column("email", sa.String(254)), sa.Column("phone", sa.String(40)), sa.Column("notes", sa.Text()),
        sa.Column("status", sa.String(20), nullable=False),
        sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("name"))
    op.create_table("partner_orders", *_base(),
        sa.Column("partner_id", sa.String(36), nullable=False), sa.Column("reference", sa.String(120), nullable=False),
        sa.Column("description", sa.Text()), sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False), sa.Column("status", sa.String(20), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True)), sa.Column("fulfilled_at", sa.DateTime(timezone=True)),
        sa.Column("cancelled_at", sa.DateTime(timezone=True)), sa.Column("cancel_reason", sa.String(500)),
        sa.ForeignKeyConstraint(["partner_id"], ["partners.id"], ondelete="CASCADE"),
        sa.CheckConstraint("amount_minor >= 0", name="ck_partner_orders_amount"),
        sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("reference"))
    op.create_index("ix_partner_orders_partner_id", "partner_orders", ["partner_id"])
    op.create_table("subscriptions", *_base(),
        sa.Column("customer", sa.String(200), nullable=False), sa.Column("plan", sa.String(120), nullable=False),
        sa.Column("amount_minor", sa.BigInteger(), nullable=False), sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("interval", sa.String(10), nullable=False), sa.Column("status", sa.String(12), nullable=False),
        sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cancelled_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("amount_minor >= 0", name="ck_subscriptions_amount"), sa.PrimaryKeyConstraint("id"))
    op.create_index("ix_subscriptions_customer", "subscriptions", ["customer"])
    op.create_table("billing_transactions", *_base(),
        sa.Column("kind", sa.String(10), nullable=False), sa.Column("amount_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False), sa.Column("customer", sa.String(200)),
        sa.Column("reference", sa.String(120)), sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("related_id", sa.String(36)), sa.Column("subscription_id", sa.String(36)),
        sa.Column("created_by", sa.String(255), nullable=False),
        sa.ForeignKeyConstraint(["related_id"], ["billing_transactions.id"]),
        sa.ForeignKeyConstraint(["subscription_id"], ["subscriptions.id"], ondelete="SET NULL"),
        sa.CheckConstraint("amount_minor > 0", name="ck_billing_amount_positive"),
        sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("reference"))
    op.create_index("ix_billing_transactions_created", "billing_transactions", ["created_at"])
    op.create_index("ix_billing_transactions_related_id", "billing_transactions", ["related_id"])
    op.create_index("ix_billing_transactions_subscription_id", "billing_transactions", ["subscription_id"])
    op.create_table("agent_workflows", *_base(),
        sa.Column("name", sa.String(200), nullable=False), sa.Column("description", sa.Text()),
        sa.Column("steps", sa.JSON(), nullable=False), sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True)), sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("name"))
    op.create_table("agent_runs", *_base(),
        sa.Column("workflow_id", sa.String(36), nullable=False), sa.Column("status", sa.String(12), nullable=False),
        sa.Column("dry_run", sa.Boolean(), nullable=False), sa.Column("triggered_by", sa.String(255), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False), sa.Column("finished_at", sa.DateTime(timezone=True)),
        sa.Column("step_results", sa.JSON(), nullable=False), sa.Column("error", sa.String(500)),
        sa.ForeignKeyConstraint(["workflow_id"], ["agent_workflows.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"))
    op.create_index("ix_agent_runs_workflow_created", "agent_runs", ["workflow_id", "created_at"])


def downgrade() -> None:
    for table in ("agent_runs", "agent_workflows", "billing_transactions", "subscriptions", "partner_orders", "partners"):
        op.drop_table(table)
