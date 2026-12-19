"""Does Chirp's course certainty match what really happens?

For every decision Chirp logged ("detected" audit record: the course it chose or suggested, its certainty, and why)
this checks what the admins ended up with. A claim of 90% should be right about 9 times in 10; if it is right only
7 times in 10, the weights are too generous. The summary shows that by certainty band and by clue, and suggests the
lowest "use it" threshold that still meets a target accuracy.
"""
from collections import defaultdict
from typing import Dict, Iterable, List, Optional

from backend.app.services.assignment_extraction.heuristics import normalise_course

BANDS = [(0.35, 0.5), (0.5, 0.65), (0.65, 0.8), (0.8, 0.9), (0.9, 0.97), (0.97, 1.01)]
MIN_PER_BAND = 20  # below this a band says too little to act on


def was_right(row: dict) -> bool:
    """The course Chirp chose or suggested is the one that stayed on the assignment."""
    return bool(row.get("predicted")) and normalise_course(row["predicted"]) == normalise_course(row.get("final"))


def summarise(rows: Iterable[dict], target_accuracy: float = 0.95, use_at: float = 0.80) -> dict:
    """rows: {predicted, score, reasons, final} per assignment whose course Chirp chose or suggested."""
    rows = [r for r in rows if r.get("predicted") and r.get("score") is not None]
    bands = []
    for lo, hi in BANDS:
        inside = [r for r in rows if lo <= r["score"] < hi]
        right = sum(was_right(r) for r in inside)
        bands.append({"from": lo, "to": min(hi, 1.0), "n": len(inside), "right": right,
                      "rate": round(right / len(inside), 2) if inside else None,
                      "expected": round(sum(r["score"] for r in inside) / len(inside), 2) if inside else None,
                      "enough_data": len(inside) >= MIN_PER_BAND})

    clues: Dict[str, List[bool]] = defaultdict(list)
    for r in rows:
        for why in r.get("reasons") or []:
            clues[why].append(was_right(r))
    by_clue = {why: {"n": len(v), "rate": round(sum(v) / len(v), 2)} for why, v in sorted(clues.items())}

    advice = _threshold_advice(rows, target_accuracy, use_at)
    return {"decisions": len(rows), "bands": bands, "by_clue": by_clue, "advice": advice}


def _threshold_advice(rows: List[dict], target: float, use_at: float) -> str:
    if len(rows) < MIN_PER_BAND * 2:
        return f"Only {len(rows)} decisions so far: too few to change anything. Keep the weights and check again later."
    for cut in [x / 100 for x in range(50, 100, 5)]:
        above = [r for r in rows if r["score"] >= cut]
        if len(above) >= MIN_PER_BAND and sum(was_right(r) for r in above) / len(above) >= target:
            if abs(cut - use_at) < 0.025:
                return f"USE_AT {use_at:.2f} is about right: from {cut:.2f} up, {target:.0%} or more were right."
            direction = "lower" if cut < use_at else "raise"
            return f"Consider to {direction} USE_AT to {cut:.2f}: from there up, {target:.0%} or more were right ({len(above)} decisions)."
    return f"No threshold reaches {target:.0%}: the clues themselves are unreliable. Check the by-clue table."


def rows_from_audit(assignments: Iterable[dict]) -> List[dict]:
    """assignments: {course_code, status, audits:[{action, previous_state, new_state}]} -> calibration rows."""
    rows = []
    for a in assignments:
        if str(a.get("status")) in ("rejected", "AssignmentStatus.REJECTED"):
            continue  # a thrown-away card says nothing about the course
        detected = next((x for x in a["audits"] if x["action"] == "detected" and (x.get("new_state") or {}).get("course")), None)
        if not detected:
            continue
        course = detected["new_state"]["course"]
        rows.append({
            "predicted": course.get("code"), "score": course.get("score"), "reasons": course.get("why") or [],
            "final": a.get("course_code"),
        })
    return rows
