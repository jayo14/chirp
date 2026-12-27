from sqlalchemy import Column, DateTime, ForeignKey, String, Text

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class ChangeRequest(Base, UUIDMixin, TimestampMixin):
    """Something a classmate said about an assignment, waiting for an admin to confirm it."""

    __tablename__ = "change_requests"

    assignment_id = Column(String(36), ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, index=True)
    kind = Column(String(20), nullable=False)  # deadline_update | cancellation | submitted
    new_deadline = Column(DateTime(timezone=True), nullable=True)
    message = Column(Text, nullable=False)
    requested_by = Column(String(128), nullable=False)
    status = Column(String(12), nullable=False, default="pending")  # pending | confirmed | dismissed
    decided_by = Column(String(128), nullable=True)
