from datetime import datetime, timedelta, timezone

import pytest

from backend.app.core.config import settings
from backend.app.models.admin_resource import AdminResource
from backend.app.models.assignment import AssignmentStatus
from backend.app.models.notification import NotificationType
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.class_routing import monitored_group_jids
from backend.app.services.notifications.notification_service import NotificationService

OTHER = "999@g.us"


@pytest.mark.asyncio
async def test_monitored_groups_include_registered_classes(test_session):
    test_session.add(AdminResource(kind="classes", name="EEE", status="active",
                                   data={"course_code": "EEE 201", "group_jid": OTHER}))
    await test_session.commit()
    groups = await monitored_group_jids(test_session)
    assert groups == [settings.CLASS_GROUP_JID, OTHER]


@pytest.mark.asyncio
async def test_digest_only_lists_that_groups_assignments(test_session, mock_gateway_client):
    repo = AssignmentRepository(test_session)
    soon = datetime.now(timezone.utc) + timedelta(days=2)
    await repo.create_assignment("CSC 301", None, "Mine", "d", deadline_at=soon,
                                 status=AssignmentStatus.PUBLISHED, target_group_jid=settings.CLASS_GROUP_JID)
    await repo.create_assignment("EEE 201", None, "Theirs", "d", deadline_at=soon,
                                 status=AssignmentStatus.PUBLISHED, target_group_jid=OTHER)
    notif = await NotificationRepository(test_session).create_notification(
        NotificationType.WEEKLY_DIGEST, OTHER, datetime.now(timezone.utc))
    await test_session.commit()

    await NotificationService(gateway_client=mock_gateway_client).execute_notification(
        notif, NotificationRepository(test_session), repo)

    text = mock_gateway_client.send_text.call_args.kwargs["text"]
    assert "EEE 201" in text and "CSC 301" not in text
