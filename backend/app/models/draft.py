from sqlalchemy import Column, ForeignKey, String, Text

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class AssignmentDraft(Base, UUIDMixin, TimestampMixin):
    """ChirpAgent's first draft of an assignment. One per assignment, shared by the class."""

    __tablename__ = "assignment_drafts"

    assignment_id = Column(String(36), ForeignKey("assignments.id", ondelete="CASCADE"), nullable=False, unique=True)
    content = Column(Text, nullable=False)
    # Fingerprint of the question the draft answers, so an edited assignment gets a new draft.
    source_hash = Column(String(64), nullable=False)
    requested_by = Column(String(255), nullable=False)
