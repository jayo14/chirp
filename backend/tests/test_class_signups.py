from datetime import datetime, timedelta, timezone

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.main import app
from backend.app.models.admin_resource import AdminResource
from backend.app.models.base import utc_now
from backend.app.models.business import Subscription
from backend.app.models.class_signup import ClassSignup
from backend.app.schemas.webhook import IncomingWhatsAppWebhook
from backend.app.services import class_signup_service as svc
from backend.app.services.orchestrator import WhatsAppOrchestrator

GROUP = "120363111111111111@g.us"
BODY = {"rep_name": "Ada Obi", "whatsapp_number": "0803 123 4567", "email": "ada@example.edu", "school": "LASUSTECH",
        "class_name": "CSC 300L Computer Science", "class_size": 80, "client_ip": "5.5.5.5"}


@pytest.fixture
async def client(test_session, monkeypatch):
    async def override_db():
        yield test_session

    async def fake_bot():
        return "2349073472065"

    monkeypatch.setattr("backend.app.api.routes.class_signups.bot_number", fake_bot)

    async def no_tell(signup):
        return None

    monkeypatch.setattr("backend.app.api.routes.class_signups._tell_admins", no_tell)
    app.dependency_overrides[get_db] = override_db
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    app.dependency_overrides.clear()


def test_phone_normalisation_and_code_matching():
    assert svc.normalize_phone("0803 123 4567") == "2348031234567"
    assert svc.normalize_phone("+234 803 123 4567") == "2348031234567"
    with pytest.raises(svc.SignupError):
        svc.normalize_phone("123")
    assert svc.match_link_code("link chirp-ab3k9z") == "CHIRP-AB3K9Z"
    assert svc.match_link_code("/link CHIRP-AB3K9Z ") == "CHIRP-AB3K9Z"
    assert svc.match_link_code("please link CHIRP-AB3K9Z") is None
    assert svc.match_link_code("link CHIRP-AB3K9Z extra") is None


@pytest.mark.asyncio
async def test_signup_status_is_private_and_honeypot_stores_nothing(client, test_session):
    res = await client.post("/api/v1/public/signups", json=BODY)
    assert res.status_code == 201
    data = res.json()
    assert data["code"].startswith("CHIRP-") and data["bot_number"] == "2349073472065" and data["trial_days"] == settings.TRIAL_DAYS
    row = (await test_session.execute(select(ClassSignup))).scalars().one()
    assert row.rep_phone == "2348031234567" and data["token"] not in (row.status_token_hash, row.ip_hash or "") and "5.5.5.5" not in str(row.ip_hash)

    ok = await client.get(f"/api/v1/public/signups/{data['id']}", params={"token": data["token"]})
    assert ok.status_code == 200 and ok.json()["status"] == "pending" and "rep_phone" not in ok.text
    assert (await client.get(f"/api/v1/public/signups/{data['id']}", params={"token": "x" * 24})).status_code == 404

    before = len((await test_session.execute(select(ClassSignup))).scalars().all())
    bot = await client.post("/api/v1/public/signups", json={**BODY, "website": "http://spam"})
    assert bot.status_code == 201
    assert len((await test_session.execute(select(ClassSignup))).scalars().all()) == before


@pytest.mark.asyncio
async def test_signup_limits(client):
    assert (await client.post("/api/v1/public/signups", json={**BODY, "whatsapp_number": "12"})).status_code == 422
    for i in range(3):  # three open sign-ups per number
        assert (await client.post("/api/v1/public/signups", json={**BODY, "client_ip": f"1.1.1.{i}"})).status_code == 201
    assert (await client.post("/api/v1/public/signups", json={**BODY, "client_ip": "9.9.9.9"})).status_code == 429
    for i in range(2):  # per-connection limit across different numbers
        assert (await client.post("/api/v1/public/signups", json={**BODY, "whatsapp_number": f"0803000000{i}", "client_ip": "7.7.7.7"})).status_code == 201
    for i in range(3):
        await client.post("/api/v1/public/signups", json={**BODY, "whatsapp_number": f"0809000000{i}", "client_ip": "7.7.7.7"})
    assert (await client.post("/api/v1/public/signups", json={**BODY, "whatsapp_number": "08051111111", "client_ip": "7.7.7.7"})).status_code == 429


@pytest.mark.asyncio
async def test_link_code_in_group_starts_trial_and_monitors_group(client, test_session, mock_gateway_client):
    data = (await client.post("/api/v1/public/signups", json=BODY)).json()
    orchestrator = WhatsAppOrchestrator(gateway_client=mock_gateway_client)

    def msg(mid, text, group=GROUP):
        return IncomingWhatsAppWebhook(messageId=mid, chatJid=group, senderJid="2348031234567@s.whatsapp.net", isGroup=True,
                                       timestamp=int(datetime.now(timezone.utc).timestamp()), text=text)

    assert (await orchestrator.handle_incoming_message(msg("m1", "link CHIRP-ZZZZZZ"), test_session))["status"] == "link_rejected"
    assert (await orchestrator.handle_incoming_message(msg("m2", "hello everyone"), test_session))["status"] == "ignored"  # not linked yet

    res = await orchestrator.handle_incoming_message(msg("m3", f"link {data['code'].lower()}"), test_session)
    assert res["status"] == "class_linked"
    assert "linked" in mock_gateway_client.send_text.call_args.kwargs["text"]

    status = (await client.get(f"/api/v1/public/signups/{data['id']}", params={"token": data["token"]})).json()
    assert status["status"] == "linked" and status["trial_ends_at"]
    cls = (await test_session.execute(select(AdminResource).where(AdminResource.kind == "classes"))).scalars().one()
    assert cls.data["group_jid"] == GROUP and cls.name == BODY["class_name"] and cls.status == "active"
    sub = (await test_session.execute(select(Subscription))).scalars().one()
    assert sub.plan == "Class trial" and sub.amount_minor == 0

    # the code works once, and the group is now monitored
    assert (await orchestrator.handle_incoming_message(msg("m4", f"link {data['code']}", "120363222222222222@g.us"), test_session))["status"] == "link_rejected"
    again = await orchestrator.handle_incoming_message(msg("m5", f"link {data['code']}"), test_session)
    assert again["status"] != "class_linked"  # the group is monitored now, so this is ordinary chat
    assert len((await test_session.execute(select(Subscription))).scalars().all()) == 1


@pytest.mark.asyncio
async def test_expired_code_is_rejected(client, test_session):
    data = (await client.post("/api/v1/public/signups", json=BODY)).json()
    row = (await test_session.execute(select(ClassSignup))).scalars().one()
    row.code_expires_at = utc_now() - timedelta(minutes=1)
    await test_session.commit()
    signup, reply = await svc.link_group(test_session, data["code"], GROUP)
    assert signup is None and "expired" in reply
    assert (await client.get(f"/api/v1/public/signups/{data['id']}", params={"token": data["token"]})).json()["status"] == "expired"


@pytest.mark.asyncio
async def test_admin_list_needs_login(client, test_session):
    await client.post("/api/v1/public/signups", json=BODY)
    assert (await client.get("/api/v1/admin/class-signups")).status_code == 403
    listed = await client.get("/api/v1/admin/class-signups", headers={"X-Admin-API-Key": settings.ADMIN_API_KEY})
    assert listed.status_code == 200 and listed.json()[0]["rep_phone"] == "2348031234567"


@pytest.mark.asyncio
async def test_groups_view_suggests_signup_and_admin_can_link_it(client, test_session, monkeypatch):
    from backend.app.services.group_directory import group_directory
    from backend.app.integrations.whatsapp_gateway import WhatsAppGatewayClient

    await client.post("/api/v1/public/signups", json=BODY)
    sent = []

    async def fake_groups(self, gateway, force=False):
        return [{"jid": "120363@g.us", "subject": "CSC 300L", "size": 90, "admins": ["2348031234567@s.whatsapp.net", "2349000000000@s.whatsapp.net"]}]

    async def fake_send(self, to, text, **_):
        sent.append((to, text))
        return {"success": True}

    monkeypatch.setattr(type(group_directory), "groups", fake_groups)
    monkeypatch.setattr(WhatsAppGatewayClient, "send_text", fake_send)
    headers = {"X-Admin-API-Key": settings.ADMIN_API_KEY}

    groups = (await client.get("/api/v1/admin/whatsapp/groups", headers=headers)).json()["items"]
    assert groups[0]["monitored"] is False and groups[0]["suggested_signup"]["class_name"] == "CSC 300L Computer Science"
    assert groups[0]["admins"][0]["phone"] == "2348031234567"

    signup_id = groups[0]["suggested_signup"]["signup_id"]
    assert (await client.post(f"/api/v1/admin/class-signups/{signup_id}/link", json={"group_jid": "999@g.us"}, headers=headers)).status_code == 422
    ok = await client.post(f"/api/v1/admin/class-signups/{signup_id}/link", json={"group_jid": "120363@g.us"}, headers=headers)
    assert ok.status_code == 200 and sent and "linked" in sent[0][1]
    after = (await client.get("/api/v1/admin/whatsapp/groups", headers=headers)).json()["items"][0]
    assert after["monitored"] is True and after["class_name"] == "CSC 300L Computer Science"


@pytest.mark.asyncio
async def test_whoever_links_the_group_reviews_its_assignments(client, test_session, mock_gateway_client):
    """A student can fill in the form; the group admin who sends the code is the one who gets the review cards."""
    from unittest.mock import AsyncMock
    from backend.app.models.assignment import AssignmentStatus
    from backend.app.repositories.admin_repo import AdminRepository
    from backend.app.repositories.assignment_repo import AssignmentRepository
    from backend.app.services.assignment_review.review_service import ReviewService
    from backend.app.services.group_directory import group_directory

    rep = "2348055555555@s.whatsapp.net"
    mock_gateway_client.list_groups = AsyncMock(return_value=[{"jid": GROUP, "admins": [rep], "members": [rep]}])
    group_directory.clear()
    try:
        data = (await client.post("/api/v1/public/signups", json=BODY)).json()
        res = await WhatsAppOrchestrator(gateway_client=mock_gateway_client).handle_incoming_message(IncomingWhatsAppWebhook(
            messageId="lk", chatJid=GROUP, senderJid=rep, isGroup=True, timestamp=int(datetime.now(timezone.utc).timestamp()),
            text=f"link {data['code']}"), test_session)
        assert res["status"] == "class_linked"

        repo = AssignmentRepository(test_session)
        mine = await repo.create_assignment(course_code="CSC 301", course_title=None, title="Trees", description="Do it", target_group_jid=GROUP,
                                            status=AssignmentStatus.PENDING_REVIEW)
        other = await repo.create_assignment(course_code="CSC 301", course_title=None, title="Other", description="Do it", target_group_jid="other@g.us",
                                             status=AssignmentStatus.PENDING_REVIEW)
        mine_id, other_id = mine.id, other.id
        await test_session.commit()
        test_session.expire_all()  # so each card is read back whole, as the webhook does
        mine, other = await repo.get_by_id(mine_id), await repo.get_by_id(other_id)
        review, admins = ReviewService(gateway_client=mock_gateway_client), AdminRepository(test_session)

        async def told(assignment):
            mock_gateway_client.send_text.reset_mock()
            await review.notify_admins_for_review(assignment, admins)
            return {c.kwargs["to"] for c in mock_gateway_client.send_text.call_args_list}

        assert rep in await told(mine)
        assert rep not in await told(other)
        mock_gateway_client.list_groups.return_value = [{"jid": GROUP, "admins": [], "members": [rep]}]
        group_directory.clear()
        assert rep not in await told(mine)  # no longer a group admin
    finally:
        group_directory.clear()


@pytest.mark.asyncio
async def test_private_work_goes_to_the_senders_own_class(test_session, mock_gateway_client, monkeypatch):
    from unittest.mock import AsyncMock
    from backend.app.services.class_routing import class_group_for_sender
    from backend.app.services.group_directory import group_directory

    monkeypatch.setattr(settings, "CLASS_GROUP_JID", "default@g.us")
    test_session.add_all([
        AdminResource(kind="classes", name="A", status="active", data={"group_jid": "a@g.us", "course_code": "CLASS-AAAAAA"}),
        AdminResource(kind="classes", name="B", status="active", data={"group_jid": "b@g.us", "course_code": "CSC 301"})])
    await test_session.commit()
    mock_gateway_client.list_groups = AsyncMock(return_value=[
        {"jid": "a@g.us", "admins": ["2348055555555@s.whatsapp.net"], "members": []},
        {"jid": "b@g.us", "admins": [], "members": []}])
    group_directory.clear()
    try:
        route = lambda who: class_group_for_sender(test_session, mock_gateway_client, who, "CSC 301")  # noqa: E731
        assert await route("2348055555555@s.whatsapp.net") == "a@g.us"  # not class B, which registered the same course
        assert await route("2348000000000@s.whatsapp.net") == "b@g.us"  # in no class: routed by course, as before
    finally:
        group_directory.clear()


@pytest.mark.asyncio
async def test_confirming_a_course_keeps_the_class(test_session, mock_gateway_client, monkeypatch):
    """A rep naming the course on a card from their group must not send the card to the default class."""
    from unittest.mock import AsyncMock
    from backend.app.models.assignment import AssignmentStatus
    from backend.app.repositories.assignment_repo import AssignmentRepository
    from backend.app.repositories.notification_repo import NotificationRepository

    monkeypatch.setattr(settings, "CLASS_GROUP_JID", "default@g.us")
    repo = AssignmentRepository(test_session)
    card = await repo.create_assignment(course_code="UNKNOWN", course_title=None, title="Trees", description="Do it", target_group_jid=GROUP,
                                        status=AssignmentStatus.PENDING_REVIEW)
    await repo.create_source(message_id="src", chat_jid=GROUP, sender_jid="1@s.whatsapp.net", sender_name="Ada", is_group=True,
                             is_forwarded=False, raw_text="Do it", raw_caption=None, source_timestamp=utc_now(), assignment_id=card.id)
    card_id = card.id
    await test_session.commit()
    test_session.expire_all()
    card = await repo.get_by_id(card_id)
    payload = IncomingWhatsAppWebhook(messageId="c", chatJid="2@s.whatsapp.net", senderJid="2@s.whatsapp.net", isGroup=False,
                                      timestamp=int(utc_now().timestamp()), text="csc301")
    await WhatsAppOrchestrator(gateway_client=mock_gateway_client)._apply_course(
        card, "CSC301", payload, test_session, repo, NotificationRepository(test_session), AsyncMock(return_value={}))
    assert card.course_code == "CSC 301" and card.target_group_jid == GROUP
