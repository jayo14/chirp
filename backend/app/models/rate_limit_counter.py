from sqlalchemy import BigInteger, Column, DateTime, String

from backend.app.core.database import Base


class RateLimitCounter(Base):
    __tablename__ = "rate_limit_counters"

    scope_key = Column(String(128), primary_key=True)
    window_start = Column(DateTime(timezone=True), nullable=False)
    count = Column(BigInteger, nullable=False, default=0)
