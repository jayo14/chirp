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


def test_a_joint_session_goes_to_both_courses_and_repeats_merge():
    got = by_course(
        "Today: ICT 305 practical from 10 to 12 PM. SEN 301/CSC 309 practical from 1 to 3 PM. "
        "Also, we are submitting ICT 305 practical task 1 to 3, CSC 309 practical task 1 to 7")
    assert set(got) == {"ICT 305", "SEN 301", "CSC 309"}
    assert "from 1 to 3 PM" in got["SEN 301"] and "from 1 to 3 PM" in got["CSC 309"]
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
