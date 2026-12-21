import logging
import base64
from typing import Optional, Dict, Any
import httpx
from backend.app.core.config import settings
from backend.app.services import maintenance

logger = logging.getLogger(__name__)

_PAUSED = {"success": False, "paused": True, "error": "Chirp is in maintenance mode"}


class WhatsAppGatewayClient:
    def __init__(
        self,
        base_url: Optional[str] = None,
        secret: Optional[str] = None,
    ):
        self.base_url = (base_url or settings.WHATSAPP_GATEWAY_URL).rstrip("/")
        self.secret = secret or settings.WHATSAPP_GATEWAY_SECRET
        self.headers = {
            "Content-Type": "application/json",
            "X-Gateway-Secret": self.secret,
        }

    async def send_text(
        self,
        to: str,
        text: str,
        quoted_message_id: Optional[str] = None,
        quoted_text: Optional[str] = None,
        mentions: Optional[list] = None,
        during_maintenance: bool = False,
    ) -> Dict[str, Any]:
        """``during_maintenance`` is only for the maintenance notice, which must reach a paused chat."""
        if not during_maintenance and await maintenance.blocks_sending(to):
            return dict(_PAUSED)
        url = f"{self.base_url}/send/text"
        payload = {
            "to": to,
            "text": text,
            "quotedMessageId": quoted_message_id,
            "quotedText": quoted_text,
            "mentions": mentions or None,
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, json=payload, headers=self.headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:
            logger.error(f"Failed to send WhatsApp text to {to}: {str(e)}")
            return {"success": False, "error": str(e)}

    async def send_buttons(
        self,
        to: str,
        text: str,
        buttons: list[dict[str, str]],
        quoted_message_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Send an interactive WhatsApp message with up to 3 reply buttons.

        Each button dict has ``id`` (payload sent back when tapped) and ``text`` (label shown to the user).
        """
        if await maintenance.blocks_sending(to):
            return dict(_PAUSED)
        url = f"{self.base_url}/send/buttons"
        payload = {
            "to": to,
            "text": text,
            "buttons": buttons,
            "quotedMessageId": quoted_message_id,
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(url, json=payload, headers=self.headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:
            logger.error(f"Failed to send WhatsApp buttons to {to}: {str(e)}")
            return {"success": False, "error": str(e)}

    async def send_media(
        self,
        to: str,
        media_type: str,  # "image" or "document"
        file_url: Optional[str] = None,
        media_base64: Optional[str] = None,
        file_name: Optional[str] = None,
        caption: Optional[str] = None,
        quoted_message_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        if await maintenance.blocks_sending(to):
            return dict(_PAUSED)
        url = f"{self.base_url}/send/media"
        payload = {
            "to": to,
            "mediaType": media_type,
            "mediaUrl": file_url,
            "mediaBase64": media_base64,
            "fileName": file_name,
            "caption": caption,
            "quotedMessageId": quoted_message_id,
        }

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                resp = await client.post(url, json=payload, headers=self.headers)
                resp.raise_for_status()
                return resp.json()
        except Exception as e:
            logger.error(f"Failed to send WhatsApp media to {to}: {str(e)}")
            return {"success": False, "error": str(e)}

    async def get_status(self) -> Dict[str, Any]:
        url = f"{self.base_url}/status"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(url, headers=self.headers)
                return resp.json()
        except Exception as e:
            return {"status": "unreachable", "error": str(e)}

    async def list_groups(self) -> Optional[list]:
        """Groups the linked number is in, with their admins. None when the gateway cannot say."""
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(f"{self.base_url}/groups", headers=self.headers)
                resp.raise_for_status()
                return resp.json().get("groups", [])
        except Exception as e:
            logger.warning(f"Could not list WhatsApp groups: {e}")
            return None

    async def get_qr_image(self) -> Optional[str]:
        """Return a short-lived pairing QR image for the authenticated admin UI."""
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{self.base_url}/qr.png", headers=self.headers)
                if response.status_code == 404:
                    return None
                response.raise_for_status()
                if response.headers.get("content-type", "").split(";")[0] != "image/png":
                    return None
                return "data:image/png;base64," + base64.b64encode(response.content).decode("ascii")
        except Exception:
            return None

    async def _session_action(self, action: str) -> bool:
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(f"{self.base_url}/session/{action}", headers=self.headers)
                resp.raise_for_status()
                return True
        except Exception as e:
            logger.error(f"WhatsApp session {action} failed: {e}")
            return False

    async def restart_session(self) -> bool:
        """Reconnect using the saved login."""
        return await self._session_action("restart")

    async def unlink_session(self) -> bool:
        """Log the device out and start a new QR pairing session."""
        return await self._session_action("unlink")
