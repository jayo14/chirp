"""One message about several courses becomes one piece of text per course, but only when it really is a list."""
from backend.app.services.assignment_extraction.splitter import split_by_course


def by_course(text):
    return {s.code: s.text for s in split_by_course(text)}


def test_the_bulleted_message_from_the_class_group_splits_in_two():
    got = by_course(
        "- ICT 305 (Data Comm): We are to work on week 1-3 To be submitted on Thursday. "
        "- For CSC 311: Attempt and submit Week 1-7 To be submitted on Thursday. Tomorrow")
    assert list(got) == ["ICT 305", "CSC 311"]
    assert "week 1-3" in got["ICT 305"] and "Week 1-7" not in got["ICT 305"]
    assert got["CSC 311"].startswith("For CSC 311") and "Week 1-7" in got["CSC 311"]


def test_a_joint_submission_goes_to_both_courses():
    got = by_course("SEN 301/CSC 309 practical report to be submitted friday. ICT 305 workbook to be submitted monday.")
    assert set(got) == {"SEN 301", "CSC 309", "ICT 305"} and got["SEN 301"] == got["CSC 309"]


def test_only_the_submissions_in_a_timetable_message_become_assignments():
    got = by_course(
        "Good morning. Let's not forget that we are having these courses today: ICT 305 practical from 10 to 12 PM. "
        "SEN 301/CSC 309 practical from 1 to 3 PM. CSC 301 practical from 3 to 5 PM. "
        "Also, we are submitting ICT 305 practical task 1 to 3, CSC 309 practical task 1 to 7, CSC 301 practical task 1 to 5")
    assert set(got) == {"ICT 305", "CSC 309", "CSC 301"}, "SEN 301 only has a class time, nothing to hand in"
    assert "task 1 to 7" in got["CSC 309"] and "from 1 to 3" not in got["CSC 309"]


def test_a_pure_timetable_is_not_split():
    assert split_by_course("Today: ICT 305 practical from 10 to 12 PM. CSC 301 practical from 3 to 5 PM.") == []


def test_a_joint_session_goes_to_both_courses_and_repeats_merge():
    got = by_course(
        "Today: ICT 305 practical from 10 to 12 PM. SEN 301/CSC 309 practical from 1 to 3 PM. "
        "Also, we are submitting ICT 305 practical task 1 to 3, CSC 309 practical task 1 to 7")
    assert set(got) == {"ICT 305", "CSC 309"}
    assert "task 1 to 7" in got["CSC 309"] and "task 1 to 3" in got["ICT 305"]
    assert not got["ICT 305"].rstrip().endswith("Also")


def test_one_course_mentioned_in_passing_is_not_split():
    assert split_by_course("CSC 301 assignment: see CSC 201 notes, due friday") == []


def test_a_single_course_or_none_is_never_split():
    assert split_by_course("SEN 301 PRACTICAL GROUP 14") == []
    assert split_by_course("Submit the assignment") == []


def test_a_long_list_of_courses_is_a_timetable_not_assignments():
    text = "\n".join(f"{c} practical task due friday" for c in ("CSC 301", "CSC 302", "CSC 303", "CSC 304", "CSC 305", "CSC 306"))
    assert split_by_course(text) == []


def test_lines_without_any_work_do_not_become_courses():
    assert split_by_course("ICT 305 lecture holds in Hall B. CSC 311 lecture holds in Hall C.") == []


def test_separate_lines_split_too():
    got = by_course("CSC 301 assignment week 2 due monday\nICT 305 workbook tasks 1-4 due tuesday")
    assert list(got) == ["CSC 301", "ICT 305"] and "monday" in got["CSC 301"] and "tuesday" in got["ICT 305"]


def test_a_trailing_deadline_sentence_is_shared_not_glued_to_the_last_course():
    from backend.app.services.assignment_extraction.splitter import split_message
    got = split_message("CSC 301 assignment week 1-3 to be submitted. ICT 305 workbook tasks 1-4 to be submitted. Both due tomorrow.")
    assert got.shared == "Both due tomorrow." and len(got.segments) == 2
    assert all("tomorrow" not in s.text for s in got.segments)


def test_a_bare_trailing_date_is_shared():
    from backend.app.services.assignment_extraction.splitter import split_message
    got = split_message("- ICT 305: work on week 1-3, submit thursday. - For CSC 311: attempt week 1-7, submit friday. Tomorrow")
    assert got.shared == "Tomorrow"


def test_a_leading_deadline_is_shared():
    from backend.app.services.assignment_extraction.splitter import split_message
    got = split_message("Due friday 5pm: CSC 301 assignment week 1-3. ICT 305 workbook tasks 1-4 to be submitted.")
    assert got.shared.startswith("Due friday") and len(got.segments) == 2


def test_a_greeting_with_the_word_today_is_not_a_shared_deadline():
    from backend.app.services.assignment_extraction.splitter import split_message
    got = split_message("Good morning, classes today. CSC 301 assignment to be submitted. ICT 305 workbook to be submitted.")
    assert got.shared == ""


def test_an_instruction_sentence_stays_with_its_course():
    from backend.app.services.assignment_extraction.splitter import split_message
    got = split_message("CSC 301 assignment to be submitted. ICT 305 workbook to be submitted. Submit via the portal.")
    assert got.shared == "" and "portal" in got.segments[-1].text
