"""A class registered as "CSC 301" must receive "csc301", "CSC-301" and "CSC 301" alike."""
import pytest

from backend.app.models.admin_resource import AdminResource
from backend.app.services.class_routing import class_group_for_course

GROUP = "120363000000000001@g.us"


async def register(session, code, jid=GROUP):
    session.add(AdminResource(kind="classes", name=code, status="active", data={"course_code": code, "group_jid": jid}))
    await session.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize("spelling", ["CSC 301", "csc301", "CSC-301", " Csc 301 "])
async def test_every_spelling_of_a_course_reaches_its_class(test_session, spelling):
    await register(test_session, "CSC 301")
    assert await class_group_for_course(test_session, spelling) == GROUP


@pytest.mark.asyncio
async def test_a_different_course_does_not_match(test_session, monkeypatch):
    from backend.app.core.config import settings
    monkeypatch.setattr(settings, "CLASS_GROUP_JID", "")
    await register(test_session, "CSC 301")
    assert await class_group_for_course(test_session, "ICT 305") is None


@pytest.mark.asyncio
async def test_an_unknown_course_never_matches_a_class(test_session, monkeypatch):
    from backend.app.core.config import settings
    monkeypatch.setattr(settings, "CLASS_GROUP_JID", "")
    await register(test_session, "UNKNOWN")
    assert await class_group_for_course(test_session, "UNKNOWN") is None
