from backend.app.services.course_calibration import rows_from_audit, summarise


def rows(n_right, n_wrong, score, why="named in the message"):
    return ([{"predicted": "CSC 301", "score": score, "reasons": [why], "final": "CSC 301"}] * n_right
            + [{"predicted": "CSC 301", "score": score, "reasons": [why], "final": "CSC 311"}] * n_wrong)


def test_bands_show_how_often_each_certainty_was_right():
    out = summarise(rows(19, 1, 0.95) + rows(6, 14, 0.7, "the AI's reading"))
    top = next(b for b in out["bands"] if b["from"] == 0.9)
    low = next(b for b in out["bands"] if b["from"] == 0.65)
    assert top["rate"] == 0.95 and top["enough_data"] and low["rate"] == 0.3
    assert out["by_clue"]["the AI's reading"]["rate"] == 0.3


def test_too_little_data_changes_nothing():
    assert "too few" in summarise(rows(3, 1, 0.9))["advice"]


def test_a_threshold_that_already_holds_is_left_alone():
    out = summarise(rows(30, 0, 0.9) + rows(5, 15, 0.6), use_at=0.8)
    assert "about right" in out["advice"] or "lower" in out["advice"]


def test_a_course_the_admin_changed_counts_as_wrong_and_a_rejected_card_is_skipped():
    data = [
        {"course_code": "CSC 311", "status": "published", "audits": [{"action": "detected", "new_state": {"course": {"code": "CSC 301", "score": 0.7, "why": ["x"]}}}]},
        {"course_code": "CSC 301", "status": "rejected", "audits": [{"action": "detected", "new_state": {"course": {"code": "CSC 301", "score": 0.9, "why": ["x"]}}}]},
    ]
    got = rows_from_audit(data)
    assert len(got) == 1 and got[0]["final"] == "CSC 311" and got[0]["predicted"] == "CSC 301"
