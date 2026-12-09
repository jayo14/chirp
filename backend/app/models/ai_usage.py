from sqlalchemy import Boolean, Column, Integer, BigInteger, String, Index

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class AIUsageLog(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "ai_usage_logs"
    __table_args__ = (
        Index("ix_ai_usage_created_at", "created_at"),
        Index("ix_ai_usage_provider_model", "provider", "model"),
        Index("ix_ai_usage_feature", "feature"),
    )

    provider = Column(String(80), nullable=False)
    model = Column(String(160), nullable=False)
    feature = Column(String(80), nullable=False)
    success = Column(Boolean, nullable=False)
    input_tokens = Column(BigInteger, nullable=True)
    output_tokens = Column(BigInteger, nullable=True)
    latency_ms = Column(Integer, nullable=False)
    cost_micros = Column(BigInteger, nullable=True)
    cost_currency = Column(String(12), nullable=True)
    pricing_version = Column(Integer, nullable=True)
    prompt_version = Column(Integer, nullable=True)
