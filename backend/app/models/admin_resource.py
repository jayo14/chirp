from sqlalchemy import Column, Index, Integer, JSON, String

from backend.app.core.database import Base
from backend.app.models.base import TimestampMixin, UUIDMixin


class AdminResource(Base, UUIDMixin, TimestampMixin):
    """Persisted configuration and operational records for admin domains."""

    __tablename__ = "admin_resources"
    __table_args__ = (
        Index("ix_admin_resources_kind_updated", "kind", "updated_at"),
        Index("ix_admin_resources_kind_status", "kind", "status"),
    )

    kind = Column(String(48), nullable=False, index=True)
    name = Column(String(200), nullable=False)
    status = Column(String(48), nullable=False, default="active")
    version = Column(Integer, nullable=False, default=1)
    data = Column(JSON, nullable=False, default=dict)
