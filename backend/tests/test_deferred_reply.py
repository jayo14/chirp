from datetime import datetime, timezone

import pytest

from backend.app.core.config import settings
from backend.app.schemas.webhook import IncomingMediaInfo as WebhookMedia, IncomingWhatsAppWebhook
from backend.app.services.orchestrator import WhatsAppOrchestrator


def _message(message_id: str, text: str) -> IncomingWhatsAppWebhook:
    return IncomingWhatsAppWebhook(
        messageId=message_id, chatJid="120363028392039203@g.us", senderJid="2348099999999@s.whatsapp.net",
        isGroup=True, timestamp=int(datetime.now(timezone.utc).timestamp()), text=text,
    )


@pytest.mark.asyncio
async def test_deferred_reply_returns_first_and_still_replies_once(test_session, mock_gateway_client, monkeypatch):
    monkeypatch.setattr(settings, "REPLY_DEBOUNCE_SECONDS", 0.2)
    chirp = WhatsAppOrchestrator(gateway_client=mock_gateway_client)

    first = await chirp.handle_incoming_message(
        _message("d1", "CSC 301 assignment: implement a stack. Submit before Monday."), test_session, defer_reply=True)
    assert first["status"] == "queued_for_review"
    assert not mock_gateway_client.send_text.called

    # The next message is taken in during the quiet period and joins the same assignment.
    second = await chirp.handle_incoming_message(_message("d2", "submission is Friday"), test_session, defer_reply=True)
    assert second["assignment_id"] == first["assignment_id"]

    await chirp.finish_pending_replies()
    assert mock_gateway_client.send_text.call_count == 1


@pytest.mark.asyncio
async def test_admins_wordless_photo_is_tracked_without_a_classification_call(test_session, mock_gateway_client, tmp_path, monkeypatch):
    from unittest.mock import AsyncMock

    monkeypatch.setattr(settings, "LOCAL_STORAGE_DIR", str(tmp_path))
    chirp = WhatsAppOrchestrator(gateway_client=mock_gateway_client)
    chirp.detection_service.detect_assignment_intent = AsyncMock()
    photo = WebhookMedia(mimeType="image/jpeg", fileName="p.jpg", dataBase64="/9j/2Q==")

    result = await chirp.handle_incoming_message(IncomingWhatsAppWebhook(
        messageId="d3", chatJid="2348000000000@s.whatsapp.net", senderJid="2348000000000@s.whatsapp.net",
        isGroup=False, timestamp=int(datetime.now(timezone.utc).timestamp()), media=photo), test_session)

    assert result["assignment_id"]
    chirp.detection_service.detect_assignment_intent.assert_not_called()
