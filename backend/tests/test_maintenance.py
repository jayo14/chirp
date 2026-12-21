"""Maintenance switches: nothing goes out to a paused chat, and people are told why."""
import pytest

from backend.app.services import maintenance

GROUP = "120363000000000001@g.us"
OTHER = "120363000000000002@g.us"
PERSON = "2348099999999@s.whatsapp.net"


@pytest.mark.asyncio
async def test_group_switch_pauses_only_that_group(test_session):
    await maintenance.set_paused(test_session, True, GROUP)
    assert await maintenance.is_paused(test_session, GROUP)
    assert not await maintenance.is_paused(test_session, OTHER)
    assert not await maintenance.is_paused(test_session, PERSON)
    assert await maintenance.state(test_session) == {"all": False, "groups": [GROUP]}


@pytest.mark.asyncio
async def test_global_switch_pauses_every_chat_and_can_be_lifted(test_session):
    await maintenance.set_paused(test_session, True)
    assert await maintenance.is_paused(test_session, GROUP)
    assert await maintenance.is_paused(test_session, PERSON)
    await maintenance.set_paused(test_session, False)
    assert not await maintenance.is_paused(test_session, GROUP)
    assert await maintenance.state(test_session) == {"all": False, "groups": []}
