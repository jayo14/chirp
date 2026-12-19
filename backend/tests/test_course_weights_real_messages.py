"""The course-certainty weights must decide the labelled real messages correctly (data: tests/data/real_course_cases.json)."""
import json
import pathlib

import pytest

from backend.app.services.course_resolution import decide, text_evidence

CASES = json.loads((pathlib.Path(__file__).parent / "data" / "real_course_cases.json").read_text())["cases"]


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["text"][:40])
def test_real_message_gets_the_expected_decision(case):
    d = decide(text_evidence(case["text"], case.get("ai_course"), case.get("ai_confidence", 0.0), case.get("has_file", False)))
    assert d.action == case["expect_action"], (d.action, d.code, d.score)
    if "expect_code" in case:
        assert d.code == case["expect_code"]
