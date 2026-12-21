"""Refuse oversized request bodies before they are read into memory."""
import json

DEFAULT_LIMIT = 2 * 1024 * 1024
# These carry base64 files: WhatsApp media and the gateway's login backup.
LARGE_LIMIT = 25 * 1024 * 1024
LARGE_PATHS = ("/api/v1/webhook/whatsapp", "/api/v1/gateway/auth-state")


class BodyLimitMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        limit = LARGE_LIMIT if scope["path"].startswith(LARGE_PATHS) else DEFAULT_LIMIT
        declared = dict(scope["headers"]).get(b"content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            return await self._refuse(send)

        # A chunked body declares no length, so count it as it arrives.
        chunks, size, more = [], 0, True
        while more:
            message = await receive()
            if message["type"] != "http.request":
                return
            size += len(message.get("body", b""))
            if size > limit:
                return await self._refuse(send)
            chunks.append(message.get("body", b""))
            more = message.get("more_body", False)

        replayed = False

        async def replay():
            nonlocal replayed
            if replayed:
                return await receive()
            replayed = True
            return {"type": "http.request", "body": b"".join(chunks), "more_body": False}

        await self.app(scope, replay, send)

    @staticmethod
    async def _refuse(send):
        body = json.dumps({"detail": "Request body too large"}).encode()
        await send({"type": "http.response.start", "status": 413,
                    "headers": [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
        await send({"type": "http.response.body", "body": body})
