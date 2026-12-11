import pytz
import pytest

from backend.app.services.deadline_management.deadline_service import DeadlineService, extract_time_of_day

LAGOS = pytz.timezone("Africa/Lagos")


def local(dt):
    return dt.astimezone(LAGOS)


@pytest.mark.parametrize("text,expected", [
    ("friday 11:59pm", (23, 59)), ("by 5 pm", (17, 0)), ("at 17:30", (17, 30)),
    ("12am", (0, 0)), ("12pm", (12, 0)), ("midnight", (23, 59)), ("noon", (12, 0)), ("nothing", None),
])
def test_time_extraction(text, expected):
    assert extract_time_of_day(text) == expected


def test_weekday_keeps_stated_time():
    dt, clarif = DeadlineService().parse_deadline("deadline moved to Friday 11:59 PM")
    assert not clarif and (local(dt).hour, local(dt).minute) == (23, 59) and local(dt).weekday() == 4


def test_defaults_to_5pm_without_time():
    dt, _ = DeadlineService().parse_deadline("Monday")
    assert (local(dt).hour, local(dt).minute) == (17, 0)


def test_calendar_date_with_time():
    dt, clarif = DeadlineService().parse_deadline("submit by 20th November 2030, 9am")
    assert not clarif and local(dt).strftime("%Y-%m-%d %H:%M") == "2030-11-20 09:00"


def test_invalid_date_needs_clarification():
    assert DeadlineService().parse_deadline("31 February 2030") == (None, True)


def test_unparseable_flags_clarification():
    assert DeadlineService().parse_deadline("sometime soon") == (None, True)
