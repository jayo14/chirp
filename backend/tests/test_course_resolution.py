"""Course certainty: clues combine, and the score decides between using, suggesting and asking."""
from backend.app.services.course_resolution import Evidence, decide, display_code, text_evidence


def test_one_named_course_is_used():
    d = decide(text_evidence("CSC 301 assignment due friday", None, 0.0, False))
    assert (d.action, d.code) == ("use", "CSC 301") and d.score >= 0.9


def test_ai_agreeing_with_the_text_is_more_certain_than_either_alone():
    alone = decide(text_evidence("CSC 301 assignment", None, 0.0, False)).score
    both = decide(text_evidence("CSC 301 assignment", "CSC 301", 0.9, False)).score
    assert both > alone


def test_an_ai_guess_the_text_does_not_support_is_only_a_suggestion():
    d = decide(text_evidence("Submit the assignment", "CSC 301", 1.0, False))
    assert d.action == "ask" and d.code == "CSC 301" and d.score < 0.8


def test_the_same_guess_from_a_file_is_trusted_more():
    text = decide(text_evidence("see attached", "CSC 301", 1.0, False)).score
    file = decide(text_evidence("see attached", "CSC 301", 1.0, True)).score
    assert file > text


def test_clues_for_one_course_add_up_to_certainty():
    d = decide([Evidence("CSC301", 0.8, "group"), Evidence("CSC301", 0.55, "recent")])
    assert d.action == "use" and d.score > 0.9


def test_two_close_courses_are_never_acted_on():
    d = decide(text_evidence("ICT 305 and CSC 311 tasks", None, 0.0, False))
    assert d.action == "ask" and d.alternatives


def test_no_clue_asks_without_a_suggestion():
    d = decide([])
    assert (d.action, d.code, d.score) == ("ask", None, 0.0)


def test_placeholder_courses_are_not_evidence():
    assert decide([Evidence("UNKNOWN", 0.9, "x")]).code is None


def test_display_code():
    assert display_code("csc-301") == "CSC 301"


def test_a_department_without_a_number_is_not_a_course():
    d = decide(text_evidence("The CSC course is no longer available", "CSC", 0.7, False))
    assert d.code is None and d.action == "ask"
