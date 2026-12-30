"""Measure how long a WhatsApp message takes through the real webhook route.

The AI, the gateway and the network distance to the database are simulated, so no keys are needed and nothing is
sent. Messages are posted one after another, waiting for each response, as the gateway does with a batch.

    python -m backend.scripts.bench_messages [--ai 1.5] [--db-rtt 0.02] [--burst 5]
"""
import argparse
import asyncio
import os
import tempfile
import time

_parser = argparse.ArgumentParser()
_parser.add_argument("--ai", type=float, default=1.5, help="seconds per AI call")
_parser.add_argument("--db-rtt", type=float, default=0.02, help="seconds per database round trip")
_parser.add_argument("--send", type=float, default=0.3, help="seconds per WhatsApp send")
_parser.add_argument("--burst", type=int, default=5, help="messages in the batch")
ARGS = _parser.parse_args()

_DB = os.path.join(tempfile.mkdtemp(), "bench.db")
os.environ.update(
    DATABASE_URL="sqlite+aiosqlite:///" + _DB, AI_PROVIDER="mock", AI_API_KEY="", AI_BASE_URL="",
    AI_FALLBACK_PROVIDERS="", APP_ENV="development", INITIAL_ADMIN_JIDS="2348000000000@s.whatsapp.net",
    CLASS_GROUP_JID="120363028392039203@g.us", WHATSAPP_GATEWAY_SECRET="bench-secret",
)

import httpx  # noqa: E402
from sqlalchemy import event  # noqa: E402
from sqlalchemy.util import await_only  # noqa: E402

from backend.app.core.database import engine, init_db  # noqa: E402
from backend.app.integrations.ai.mock import MockAIProvider  # noqa: E402
from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient  # noqa: E402
from backend.app.main import app  # noqa: E402

queries = 0
replies: list[float] = []


def _slow_ai(original):
    async def call(self, *args, **kwargs):
        await asyncio.sleep(ARGS.ai)
        return await original(self, *args, **kwargs)
    return call


async def _fake_send(self, *args, **kwargs):
    await asyncio.sleep(ARGS.send)
    replies.append(time.perf_counter())
    return {"success": True, "messageId": f"out-{len(replies)}"}


async def _no_groups(self):
    return []


def _round_trip(*_):
    global queries
    queries += 1
    await_only(asyncio.sleep(ARGS.db_rtt))


MockAIProvider.classify_message = _slow_ai(MockAIProvider.classify_message)
MockAIProvider.extract_assignment = _slow_ai(MockAIProvider.extract_assignment)
WhatsAppGatewayClient.send_text = _fake_send
WhatsAppGatewayClient.send_buttons = _fake_send
WhatsAppGatewayClient.list_groups = _no_groups


def message(n: int) -> dict:
    return {
        "messageId": f"bench-{n}", "chatJid": "120363028392039203@g.us",
        "senderJid": f"23480999999{n:02d}@s.whatsapp.net", "senderName": f"Student {n}", "isGroup": True,
        "timestamp": int(time.time()),
        "text": f"CSC {301 + n} assignment: implement a stack and explain its operations. Submit before Monday.",
    }


async def drain() -> None:
    """Wait for any reply still being written after its webhook was answered."""
    others = [t for t in asyncio.all_tasks() if t is not asyncio.current_task() and t.get_name().startswith("reply:")]
    await asyncio.gather(*others)


async def main() -> None:
    global queries
    await init_db()
    event.listen(engine.sync_engine, "before_cursor_execute", _round_trip)
    transport = httpx.ASGITransport(app=app)
    headers = {"X-Gateway-Secret": "bench-secret"}
    async with httpx.AsyncClient(transport=transport, base_url="http://bench") as client:
        start = time.perf_counter()
        response = await client.post("/api/v1/webhook/whatsapp", json=message(0), headers=headers)
        response.raise_for_status()
        acked = time.perf_counter() - start
        await drain()
        single_queries, single_reply = queries, replies[0] - start

        replies.clear()
        start = time.perf_counter()
        for n in range(1, ARGS.burst + 1):
            (await client.post("/api/v1/webhook/whatsapp", json=message(n), headers=headers)).raise_for_status()
        taken_in = time.perf_counter() - start
        await drain()
        all_replied = max(replies) - start

    print(f"assumed: ai={ARGS.ai}s db_rtt={ARGS.db_rtt}s send={ARGS.send}s burst={ARGS.burst}")
    print(f"one message: webhook answered {acked:.2f}s, reply sent {single_reply:.2f}s, {single_queries} DB queries")
    print(f"batch: all taken in {taken_in:.2f}s, all replied {all_replied:.2f}s, {len(replies)} replies")
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
