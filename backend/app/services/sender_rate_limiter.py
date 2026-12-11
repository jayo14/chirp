import time
from collections import defaultdict, deque


class SlidingWindowLimiter:
    """Small in-process sliding-window limiter, used to cap AI work per WhatsApp sender."""

    def __init__(self, limit: int, window_seconds: int):
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, now: float | None = None) -> bool:
        now = time.monotonic() if now is None else now
        hits = self._hits[key]
        while hits and now - hits[0] > self.window:
            hits.popleft()
        if not hits:
            # Drop idle keys so the dict cannot grow without bound.
            self._hits.pop(key, None)
            hits = self._hits[key]
        if len(hits) >= self.limit:
            return False
        hits.append(now)
        return True
