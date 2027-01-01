import pytest

from backend.app.repositories.admin_repo import AdminRepository
from backend.app.services.group_directory import GroupDirectory


class FakeGateway:
    def __init__(self, groups):
        self.groups, self.calls = groups, 0

    async def list_groups(self):
        self.calls += 1
        return self.groups


GROUPS = [{"jid": "g1@g.us", "subject": "CSC 101", "size": 40, "admins": ["2348096044860@s.whatsapp.net"]}]


def test_local_nigerian_numbers_match_whatsapp_jids():
    n = AdminRepository.normalize_jid
    assert n("+234 809 604 4860") == "2348096044860"
    assert n("08096044860") == n("2348096044860@s.whatsapp.net")  # suffix does not matter
    assert n("1@lid") == "1@lid"  # privacy ids keep their domain


@pytest.mark.asyncio
async def test_group_admin_lookup_and_caching():
    gw = FakeGateway(GROUPS)
    d = GroupDirectory()
    assert await d.is_group_admin(gw, "g1@g.us", "2348096044860@s.whatsapp.net") is True
    assert await d.is_group_admin(gw, "g1@g.us", "2348000000000@s.whatsapp.net") is False
    assert gw.calls == 1  # second answer came from the cache
    assert await d.admin_groups(gw, "08096044860", ["g1@g.us", "g2@g.us"]) == {"g1@g.us"}


@pytest.mark.asyncio
async def test_unknown_when_gateway_cannot_say():
    d = GroupDirectory()
    assert await d.is_group_admin(FakeGateway(None), "g1@g.us", "1") is None
    assert await d.is_group_admin(FakeGateway([]), "g9@g.us", "1") is None


def test_delivery_address_for_phone_numbers():
    assert AdminRepository.to_whatsapp_jid("08096044860") == "2348096044860@s.whatsapp.net"
    assert AdminRepository.to_whatsapp_jid("2348096044860@s.whatsapp.net") == "2348096044860@s.whatsapp.net"
    assert AdminRepository.to_whatsapp_jid("1@lid") == "1@lid"


@pytest.mark.asyncio
async def test_members_listed_by_privacy_id_are_matched_from_their_private_chat():
    """Big groups list members as @lid while the message sender is a phone number."""
    gw = FakeGateway([{"jid": "a@g.us", "admins": [], "members": ["777@lid"]}, {"jid": "b@g.us", "admins": [], "members": ["888@lid"]}])
    d, me = GroupDirectory(), "2348077777777@s.whatsapp.net"
    assert await d.member_groups(gw, me, ["a@g.us", "b@g.us"]) == set()
    d.learn(me, "777@lid")
    assert await d.member_groups(gw, me, ["a@g.us", "b@g.us"]) == {"a@g.us"}
    assert await d.is_member(gw, "a@g.us", me) and not await d.is_member(gw, "b@g.us", me)
    d.learn("2348088888888@s.whatsapp.net", "120363@g.us")  # a group chat says nothing about who someone is
    assert await d.member_groups(gw, "2348088888888@s.whatsapp.net", ["a@g.us", "b@g.us"]) == set()
