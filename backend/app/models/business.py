from sqlalchemy import BigInteger, Boolean, CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, JSON, String, Text
from sqlalchemy.orm import relationship

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class Partner(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "partners"

    name = Column(String(200), nullable=False, unique=True)
    contact_name = Column(String(200), nullable=True)
    email = Column(String(254), nullable=True)
    phone = Column(String(40), nullable=True)
    notes = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="active")  # active | inactive

    orders = relationship("PartnerOrder", back_populates="partner", cascade="all, delete-orphan")


class PartnerOrder(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "partner_orders"
    __table_args__ = (CheckConstraint("amount_minor >= 0", name="ck_partner_orders_amount"),)

    partner_id = Column(String(36), ForeignKey("partners.id", ondelete="CASCADE"), nullable=False, index=True)
    reference = Column(String(120), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    amount_minor = Column(BigInteger, nullable=False, default=0)
    currency = Column(String(3), nullable=False, default="NGN")
    status = Column(String(20), nullable=False, default="requested")  # requested | confirmed | fulfilled | cancelled
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    fulfilled_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
    cancel_reason = Column(String(500), nullable=True)

    partner = relationship("Partner", back_populates="orders", lazy="joined")


class BillingTransaction(Base, UUIDMixin, TimestampMixin):
    """Append-only ledger. Refunds point at the payment they reduce; nothing is edited or deleted."""

    __tablename__ = "billing_transactions"
    __table_args__ = (
        CheckConstraint("amount_minor > 0", name="ck_billing_amount_positive"),
        Index("ix_billing_transactions_created", "created_at"),
    )

    kind = Column(String(10), nullable=False)  # payment | refund
    amount_minor = Column(BigInteger, nullable=False)
    currency = Column(String(3), nullable=False, default="NGN")
    customer = Column(String(200), nullable=True)
    reference = Column(String(120), nullable=True, unique=True)
    reason = Column(String(500), nullable=False)
    related_id = Column(String(36), ForeignKey("billing_transactions.id"), nullable=True, index=True)
    subscription_id = Column(String(36), ForeignKey("subscriptions.id", ondelete="SET NULL"), nullable=True, index=True)
    created_by = Column(String(255), nullable=False, default="api-key-admin")


class Subscription(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "subscriptions"
    __table_args__ = (CheckConstraint("amount_minor >= 0", name="ck_subscriptions_amount"),)

    customer = Column(String(200), nullable=False, index=True)
    plan = Column(String(120), nullable=False)
    amount_minor = Column(BigInteger, nullable=False, default=0)
    currency = Column(String(3), nullable=False, default="NGN")
    interval = Column(String(10), nullable=False, default="monthly")  # monthly | termly | yearly
    status = Column(String(12), nullable=False, default="active")  # active | paused | cancelled
    current_period_end = Column(DateTime(timezone=True), nullable=False)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)


class AgentWorkflow(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "agent_workflows"

    name = Column(String(200), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    steps = Column(JSON, nullable=False, default=list)  # [{"action": "...", "params": {...}}]
    enabled = Column(Boolean, nullable=False, default=True)
    last_run_at = Column(DateTime(timezone=True), nullable=True)
    interval_minutes = Column(Integer, nullable=True)  # run automatically every N minutes; null = manual only

    runs = relationship("AgentRun", back_populates="workflow", cascade="all, delete-orphan")


class AgentRun(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "agent_runs"
    __table_args__ = (Index("ix_agent_runs_workflow_created", "workflow_id", "created_at"),)

    workflow_id = Column(String(36), ForeignKey("agent_workflows.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(12), nullable=False, default="running")  # running | succeeded | failed
    dry_run = Column(Boolean, nullable=False, default=False)
    triggered_by = Column(String(255), nullable=False, default="api-key-admin")
    started_at = Column(DateTime(timezone=True), nullable=False)
    finished_at = Column(DateTime(timezone=True), nullable=True)
    step_results = Column(JSON, nullable=False, default=list)
    error = Column(String(500), nullable=True)

    workflow = relationship("AgentWorkflow", back_populates="runs")
