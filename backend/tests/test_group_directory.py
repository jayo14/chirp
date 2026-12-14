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
    assert n("08096044860") == n("2348096044860@s.whatsapp.net").partition("@")[0]
    assert n("+234 809 604 4860") == "2348096044860"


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
