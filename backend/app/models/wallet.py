from sqlalchemy import BigInteger, Column, ForeignKey, String

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class WalletEntry(Base, UUIDMixin, TimestampMixin):
    """Append-only. A student's balance is the sum of their entries: money in is positive, charges negative."""

    __tablename__ = "wallet_entries"

    student = Column(String(128), nullable=False, index=True)  # normalised phone or WhatsApp id
    kind = Column(String(10), nullable=False)  # topup | charge
    amount_minor = Column(BigInteger, nullable=False)
    assignment_id = Column(String(36), ForeignKey("assignments.id", ondelete="SET NULL"), nullable=True)
    # Unique, so one bank transfer is credited once and one student pays for one assignment once.
    reference = Column(String(200), nullable=False, unique=True)
    note = Column(String(500), nullable=True)
    created_by = Column(String(255), nullable=False)
