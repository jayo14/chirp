"""Live smoke test for Chirp's configured AI provider and failover chain."""

import asyncio
import logging
from backend.app.integrations.ai.factory import get_ai_provider
from backend.app.integrations.ai.fallback import FallbackAIProvider

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

SAMPLE_TEXT = (
    "CSC 301 Assignment: Implement a doubly linked list in C. "
    "Submit PDF on Friday by 5:00 PM."
)


async def test_single(label: str, provider) -> bool:
    model = getattr(provider, "model", "n/a")
    base_url = getattr(provider, "base_url", "default")
    print(f"\n--- Testing {label} ({type(provider).__name__}, model={model}, base_url={base_url}) ---")
    try:
        cls_res = await provider.classify_message(SAMPLE_TEXT)
        print(f"  [PASS] classify_message -> candidate={cls_res.is_assignment_candidate}, "
              f"type={cls_res.classification_type}, course={cls_res.related_course_code}")
        ext_res = await provider.extract_assignment(SAMPLE_TEXT)
        print(f"  [PASS] extract_assignment -> course={ext_res.course_code}, "
              f"title={ext_res.assignment_title}, deadline={ext_res.deadline_iso}")
        return True
    except Exception as e:
        print(f"  [FAIL] {e}")
        return False


async def main() -> None:
    provider = get_ai_provider()

    if isinstance(provider, FallbackAIProvider):
        print(f"Loaded FallbackAIProvider with {len(provider.providers)} provider(s).")
        for idx, p in enumerate(provider.providers):
            role = "Primary" if idx == 0 else f"Fallback {idx}"
            await test_single(role, p)

        print("\n=== Testing End-to-End Failover Chain ===")
        await test_single("Failover Chain", provider)
    else:
        print("Loaded single AIProvider (no fallbacks configured).")
        await test_single("Primary", provider)


if __name__ == "__main__":
    asyncio.run(main())
