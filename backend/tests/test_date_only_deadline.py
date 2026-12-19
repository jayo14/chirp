"""A deadline given as a day has no submission time: none is invented, and reminders go out at fixed hours."""
from datetime import datetime, timedelta, timezone

import pytest
import pytz

from backend.app.services.deadline_management.deadline_service import DeadlineService

SERVICE = DeadlineService("Africa/Lagos")
LAGOS = pytz.timezone("Africa/Lagos")


def local(value):
    return value.astimezone(LAGOS)


def next_week():
    return (datetime.now(LAGOS) + timedelta(days=7)).strftime("%Y-%m-%d")


@pytest.mark.parametrize("text", ["submit on monday", "due tomorrow", "submission today"])
def test_no_time_is_invented(text):
    deadline, _ = SERVICE.parse_deadline(text)
    assert not SERVICE.has_time(deadline)
    assert "PM" not in SERVICE.format_deadline_friendly(deadline)
    assert "PM" not in SERVICE.format_deadline_for_display(deadline)


@pytest.mark.parametrize("text", ["monday 5pm", "monday at 17:00", "monday midnight"])
def test_a_stated_time_is_kept(text):
    deadline, _ = SERVICE.parse_deadline(text)
    assert SERVICE.has_time(deadline)


def test_reminders_are_5pm_the_day_before_then_8am_on_the_day():
    deadline, _ = SERVICE.parse_deadline(next_week())
    first, second = [local(at) for at in SERVICE.date_only_reminders(deadline)]
    assert (first.date(), first.hour) == (local(deadline).date() - timedelta(days=1), 17)
    assert (second.date(), second.hour) == (local(deadline).date(), 8)
    assert SERVICE.calculate_reminder_time(deadline) == first.astimezone(pytz.UTC)


def test_once_both_reminder_hours_have_passed_nothing_is_scheduled():
    yesterday = (datetime.now(LAGOS) - timedelta(days=1)).strftime("%Y-%m-%d")
    deadline, _ = SERVICE.parse_deadline(yesterday)
    assert SERVICE.calculate_reminder_time(deadline) is None


def test_states_time():
    assert SERVICE.states_time("submit by 4 p.m") and SERVICE.states_time("in 2 hours")
    assert not SERVICE.states_time("CSC 301 week 1-7, submit on Monday 21 December")
