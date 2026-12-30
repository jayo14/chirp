from datetime import datetime, timezone

import pytest

from backend.app.core.config import settings
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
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
