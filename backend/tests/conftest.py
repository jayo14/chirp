import os
import tempfile

# Must be set before the app (and its settings/engine) is imported: tests must never reach
# a real AI provider or the developer's database, whatever backend/.env contains.
os.environ["AI_PROVIDER"] = "mock"
os.environ["AI_API_KEY"] = ""
os.environ["AI_BASE_URL"] = ""
os.environ["AI_FALLBACK_PROVIDERS"] = ""
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///" + os.path.join(tempfile.gettempdir(), "chirp_pytest.db")
os.environ["INITIAL_ADMIN_JIDS"] = "2348000000000@s.whatsapp.net"

import pytest
import pytest_asyncio
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from backend.app.core.config import settings
from backend.app.models import Base
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient
from unittest.mock import AsyncMock


@pytest.fixture(autouse=True)
def reset_ai_breaker():
    from backend.app.integrations.ai.fallback import reset_breaker
    reset_breaker()
    yield
    reset_breaker()


@pytest.fixture(autouse=True)
def reset_ai_alerts():
    from backend.app.services import ai_alerts
    ai_alerts.reset()
    yield
    ai_alerts.reset()


@pytest.fixture(autouse=True)
def no_reply_debounce(monkeypatch):
    monkeypatch.setattr(settings, "REPLY_DEBOUNCE_SECONDS", 0)


@pytest.fixture(autouse=True)
def isolate_ai_settings(monkeypatch):
    """Ensure tests always use the mock AI provider and never call external APIs."""
    monkeypatch.setattr(settings, "AI_PROVIDER", "mock")
    monkeypatch.setattr(settings, "AI_API_KEY", None)
    monkeypatch.setattr(settings, "AI_BASE_URL", None)
    monkeypatch.setattr(settings, "AI_FALLBACK_PROVIDERS", None)


@pytest_asyncio.fixture
async def test_engine():
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        echo=False,
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield engine
    await engine.dispose()


@pytest_asyncio.fixture
async def test_session(test_engine) -> AsyncGenerator[AsyncSession, None]:
    session_factory = async_sessionmaker(
        test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    async with session_factory() as session:
        yield session


@pytest.fixture
def mock_gateway_client():
    client = WhatsAppGatewayClient(base_url="http://mock-gateway:3000", secret="test-secret")
    client.send_text = AsyncMock(return_value={"success": True, "messageId": "msg_mock_text_123"})
    client.send_media = AsyncMock(return_value={"success": True, "messageId": "msg_mock_media_456"})
    client.get_status = AsyncMock(return_value={"status": "connected", "connectedPhone": "2348000000000"})
    return client
