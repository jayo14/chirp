from sqlalchemy import Column, String, JSON, ForeignKey, Index
from sqlalchemy.orm import relationship
from backend.app.core.database import Base
from backend.app.models.base import UUIDMixin, TimestampMixin


class AssignmentAuditLog(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "assignment_audit_logs"

    assignment_id = Column(
        String(36),
        ForeignKey("assignments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    action = Column(String(100), nullable=False)
    actor_jid = Column(String(128), nullable=True)
    previous_state = Column(JSON, nullable=True)
    new_state = Column(JSON, nullable=True)

    assignment = relationship("Assignment", back_populates="audit_logs")


class AdminAuditEvent(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "admin_audit_events"
    __table_args__ = (
        Index("ix_admin_audit_events_created_at", "created_at"),
        Index("ix_admin_audit_events_entity", "entity_type", "entity_id"),
    )

    actor: str = Column(String(255), nullable=False)
    action: str = Column(String(100), nullable=False, index=True)
    entity_type: str = Column(String(80), nullable=False)
    entity_id: str = Column(String(128), nullable=True)
    details = Column(JSON, nullable=False, default=dict)
