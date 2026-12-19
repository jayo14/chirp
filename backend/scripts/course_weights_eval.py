"""Score the course-certainty weights against labelled messages, and show how far each weight can move.

    python -m backend.scripts.course_weights_eval

A weight is "safe" while every labelled case keeps its expected decision. The wider that range, the less the exact
number matters; a weight sitting at the edge of its range is the one to look at first.
"""
import json
import pathlib

from backend.app.services import course_resolution as cr

CASES = json.loads((pathlib.Path(__file__).resolve().parents[1] / "tests" / "data" / "real_course_cases.json").read_text())["cases"]

GRID = {
    "USE_AT": [0.65, 0.70, 0.75, 0.80, 0.85, 0.90, 0.95],
    "ASK_AT": [0.15, 0.25, 0.35, 0.45, 0.55],
    "AI_ALONE_MAX": [0.40, 0.50, 0.60, 0.70, 0.80, 0.90],
    "AI_FROM_FILE_MAX": [0.60, 0.70, 0.80, 0.85, 0.90, 0.95],
    "EXPLICIT_IN_TEXT": [0.80, 0.90, 0.95, 0.98],
    "AI_AGREES_WITH_TEXT": [0.70, 0.80, 0.90, 0.95],
}


def failures() -> list:
    bad = []
    for c in CASES:
        d = cr.decide(cr.text_evidence(c["text"], c.get("ai_course"), c.get("ai_confidence", 0.0), c.get("has_file", False)),
                      use_at=cr.USE_AT, ask_at=cr.ASK_AT)
        if d.action != c["expect_action"] or ("expect_code" in c and d.code != c["expect_code"]):
            bad.append((c["text"][:50], d.action, d.code, d.score))
    return bad


def main() -> None:
    base = failures()
    print(f"{len(CASES)} labelled messages. Current weights: {len(CASES) - len(base)} right, {len(base)} wrong")
    for row in base:
        print("  wrong:", row)
    print()
    for name, values in GRID.items():
        current = getattr(cr, name)
        cells = []
        for v in values:
            setattr(cr, name, v)
            n = len(failures())
            cells.append(f"{v:.2f}{'*' if v == current else ' '}:{len(CASES) - n}/{len(CASES)}")
        setattr(cr, name, current)
        print(f"{name:22s} " + "  ".join(cells))
    print("\n* = current value. Cells are cases decided correctly at that value.")


if __name__ == "__main__":
    main()
