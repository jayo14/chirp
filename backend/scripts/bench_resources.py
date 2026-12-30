"""Measure the backend's memory use and AI calls with a real server process.

The AI provider and the WhatsApp gateway are one local stand-in, so no keys are needed and nothing leaves the
machine. Linux only (reads /proc). Run from the repository root:

    python -m backend.scripts.bench_resources [--media-mb 10] [--media-count 5]
"""
import argparse
import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
from PIL import Image

GROUP = "120363028392039203@g.us"
ADMIN = "2348000000000@s.whatsapp.net"
calls: list[tuple[str, int]] = []


class Stub(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self._answer({"groups": []})

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("content-length", 0)))
        if not self.path.endswith("/chat/completions"):
            return self._answer({"success": True, "messageId": "out"})
        content = json.loads(body)["messages"][0]["content"]
        prompt = content if isinstance(content, str) else content[0]["text"]
        kind = "classify" if "Classify this" in prompt else "extract"
        calls.append((kind, len(body)))
        answer = {"is_assignment_candidate": True, "classification_type": "new_assignment", "confidence": 0.95,
                  "related_course_code": "CSC 301", "reasoning": "stub"} if kind == "classify" else {
            "course_code": "CSC 301", "assignment_title": "Stacks", "description": "Implement a stack.",
            "questions": ["Implement a stack."], "deadline_iso": None, "deadline_clarification_needed": True,
            "confidence": 0.9}
        self._answer({"choices": [{"message": {"content": json.dumps(answer)}}]})

    def _answer(self, data):
        body = json.dumps(data).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def memory(pid: int, field: str) -> float:
    with open(f"/proc/{pid}/status") as status:
        return next(int(line.split()[1]) for line in status if line.startswith(field)) / 1024


def photo(megabytes: float) -> str:
    """A readable JPEG padded to the wanted size (decoders ignore bytes after the end of the image)."""
    out = io.BytesIO()
    Image.new("RGB", (1200, 1600), "white").save(out, "JPEG")
    return base64.b64encode(out.getvalue().ljust(int(megabytes * 1024 * 1024), b"\0")).decode()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--media-mb", type=float, default=10)
    parser.add_argument("--media-count", type=int, default=5)
    args = parser.parse_args()

    stub = ThreadingHTTPServer(("127.0.0.1", 0), Stub)
    threading.Thread(target=stub.serve_forever, daemon=True).start()
    stub_url = f"http://127.0.0.1:{stub.server_port}"
    with ThreadingHTTPServer(("127.0.0.1", 0), Stub) as spare:
        port = spare.server_port
    work = tempfile.mkdtemp()
    env = dict(
        os.environ, DATABASE_URL=f"sqlite+aiosqlite:///{work}/bench.db", APP_ENV="development", AI_PROVIDER="openai",
        AI_API_KEY="stub", AI_BASE_URL=stub_url, AI_FALLBACK_PROVIDERS="", WHATSAPP_GATEWAY_URL=stub_url,
        WHATSAPP_GATEWAY_SECRET="bench-secret", CLASS_GROUP_JID=GROUP, LOCAL_STORAGE_DIR=f"{work}/uploads",
        INITIAL_ADMIN_JIDS=ADMIN, STORAGE_PROVIDER="local",
    )
    server = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.app.main:app", "--port", str(port), "--log-level", "warning"],
        env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    client = httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=120,
                          headers={"X-Gateway-Secret": "bench-secret"})
    try:
        for _ in range(200):
            try:
                client.get("/health")
                break
            except httpx.TransportError:
                time.sleep(0.1)
        print(f"memory idle: {memory(server.pid, 'VmRSS'):.0f} MB")

        sent = 0

        def post(text=None, media=None, admin=False):
            nonlocal sent
            sent += 1
            client.post("/api/v1/webhook/whatsapp", json={
                "messageId": f"m{sent}", "chatJid": ADMIN if admin else GROUP,
                "senderJid": ADMIN if admin else f"23480{sent:08d}@s.whatsapp.net", "isGroup": not admin, "timestamp": int(time.time()), "text": text,
                "media": {"mimeType": "image/jpeg", "fileName": "photo.jpg", "dataBase64": media} if media else None,
            }).raise_for_status()

        for label, text in [
            ("chatter", "who is going for lunch?"),
            ("question", "please when is the CSC 301 assignment due?"),
            ("text assignment", "CSC 301 assignment: implement a stack. Submit before Monday."),
            ("two courses", "CSC 302 assignment: solve week 1 questions, submit Thursday. "
                            "ICT 305 assignment: finish workbook tasks 1-4 and submit."),
        ]:
            calls.clear()
            post(text)
            print(f"AI calls, {label}: {[kind for kind, _ in calls]} {sum(n for _, n in calls)} bytes sent")

        calls.clear()
        post(media=photo(0.2))
        print(f"AI calls, photo without caption: {[kind for kind, _ in calls]} {sum(n for _, n in calls)} bytes sent")

        calls.clear()
        post(media=photo(0.2), admin=True)
        print(f"AI calls, admin's private photo: {[kind for kind, _ in calls]} {sum(n for _, n in calls)} bytes sent")

        big = photo(args.media_mb)
        for _ in range(args.media_count):
            post(media=big)
        print(f"memory after {args.media_count} x {args.media_mb:g} MB photos back to back: "
              f"peak {memory(server.pid, 'VmHWM'):.0f} MB, now {memory(server.pid, 'VmRSS'):.0f} MB")
        time.sleep(8)  # let the pending replies go out
    finally:
        server.terminate()
        server.wait(timeout=30)
        stub.shutdown()


if __name__ == "__main__":
    main()
