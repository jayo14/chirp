from sqlalchemy import Column, DateTime, String

from backend.app.core.database import Base


class AdminPresence(Base):
    __tablename__ = "admin_presence"

    session_hash = Column(String(64), primary_key=True)
    last_seen_at = Column(DateTime(timezone=True), nullable=False, index=True)
