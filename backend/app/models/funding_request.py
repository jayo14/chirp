from sqlalchemy import BigInteger, Column, String

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class FundingRequest(Base, UUIDMixin, TimestampMixin):
    """A payment link Chirp gave a student. The wallet is credited only when the provider confirms this reference."""

    __tablename__ = "funding_requests"

    reference = Column(String(64), nullable=False, unique=True, index=True)
    student = Column(String(128), nullable=False, index=True)
    chat_jid = Column(String(128), nullable=False)
    amount_minor = Column(BigInteger, nullable=False)
    status = Column(String(10), nullable=False, default="pending")  # pending | paid
