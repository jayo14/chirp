from sqlalchemy import BigInteger, Boolean, Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class AIProviderAccount(Base, UUIDMixin, TimestampMixin):
    """An AI provider credential added from the admin dashboard."""

    __tablename__ = "ai_provider_accounts"

    kind = Column(String(40), nullable=False)
    name = Column(String(120), nullable=False)
    base_url = Column(String(500), nullable=True)
    api_key_encrypted = Column(Text, nullable=False)
    key_hint = Column(String(16), nullable=False, default="")
    enabled = Column(Boolean, nullable=False, default=True)
    last_synced_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(String(300), nullable=True)

    models = relationship(
        "AIModel", back_populates="account", cascade="all, delete-orphan", lazy="selectin"
    )


class AIModel(Base, UUIDMixin, TimestampMixin):
    """A model discovered under a provider account, with routing priority and health."""

    __tablename__ = "ai_models"
    __table_args__ = (UniqueConstraint("account_id", "model_id", name="uq_ai_models_account_model"),)

    account_id = Column(String(36), ForeignKey("ai_provider_accounts.id", ondelete="CASCADE"), nullable=False, index=True)
    model_id = Column(String(200), nullable=False)
    score = Column(Integer, nullable=False, default=0)
    supports_vision = Column(Boolean, nullable=False, default=False)
    enabled = Column(Boolean, nullable=False, default=False)
    priority = Column(Integer, nullable=False, default=1000)
    manual = Column(Boolean, nullable=False, default=False)
    probe_ok = Column(Boolean, nullable=True)
    probe_latency_ms = Column(Integer, nullable=True)
    last_error = Column(String(300), nullable=True)
    consecutive_failures = Column(Integer, nullable=False, default=0)
    cooldown_until = Column(DateTime(timezone=True), nullable=True)
    success_count = Column(BigInteger, nullable=False, default=0)
    failure_count = Column(BigInteger, nullable=False, default=0)
    last_used_at = Column(DateTime(timezone=True), nullable=True)

    account = relationship("AIProviderAccount", back_populates="models", lazy="joined")
