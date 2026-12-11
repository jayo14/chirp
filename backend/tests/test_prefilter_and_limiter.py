from backend.app.services.assignment_detection.detection_service import looks_relevant
from backend.app.services.sender_rate_limiter import SlidingWindowLimiter


def test_prefilter_skips_small_talk_and_keeps_assignments():
    assert not looks_relevant("Guys who is going for tutorial today?")
    assert not looks_relevant("lol that was funny")
    assert looks_relevant("Assignment on stacks, submit Friday")
    assert looks_relevant("CSC301 class moved")
    assert looks_relevant("deadline moved to Monday")


def test_limiter_blocks_then_recovers():
    limiter = SlidingWindowLimiter(limit=2, window_seconds=10)
    assert limiter.allow("a", now=0) and limiter.allow("a", now=1)
    assert not limiter.allow("a", now=2)
    assert limiter.allow("b", now=2)
    assert limiter.allow("a", now=12)
