import logging
from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status, Request
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select, func, or_
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.database import get_db
from backend.app.core.security import verify_admin_auth, require_role
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.schemas.assignment import AssignmentOut, AssignmentCreate, AssignmentUpdate
from backend.app.schemas.admin import AdminApprovalRequest, AdminRejectionRequest
from backend.app.repositories.assignment_repo import AssignmentRepository
from backend.app.services.class_routing import class_group_for_course
from backend.app.repositories.notification_repo import NotificationRepository
from backend.app.services.assignment_review.review_service import ReviewService
from backend.app.services.calendar_service import CalendarService
from backend.app.api.pagination import page_result
from backend.app.services.admin_audit_service import actor_from_request, record_admin_event
from fastapi.responses import Response
from backend.app.services.drafting.draft_service import DOCX_MIME, DraftError, DraftService, build_docx, file_name

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/assignments",
    tags=["Assignments"],
    dependencies=[Depends(verify_admin_auth)],
)


_draft_service = DraftService()


def get_review_service() -> ReviewService:
    return ReviewService()


@router.get("/calendar.ics")
async def get_assignments_calendar_feed(db: AsyncSession = Depends(get_db)):
    """
    Subscribable iCalendar feed (.ics) for Google Calendar, Apple Calendar, Outlook.
    """
    repo = AssignmentRepository(db)
    now_utc = datetime.now(timezone.utc)
    upcoming = await repo.list_active_upcoming(now_utc)
    ics_content = CalendarService.generate_ics(upcoming)
    return Response(
        content=ics_content,
        media_type="text/calendar",
        headers={"Content-Disposition": 'inline; filename="assignments.ics"'},
    )


@router.get("")
async def list_assignments(
    status_filter: Optional[AssignmentStatus] = Query(None, alias="status"),
    search: Optional[str] = Query(None, max_length=200),
    sort: str = Query("created_at", pattern="^(created_at|deadline_at|course_code|title|status)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
    page: Optional[int] = Query(None, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    filters = []
    if status_filter:
        filters.append(Assignment.status == status_filter)
    if search:
        needle = f"%{search.strip()}%"
        filters.append(or_(
            Assignment.short_code.ilike(needle),
            Assignment.course_code.ilike(needle),
            Assignment.course_title.ilike(needle),
            Assignment.title.ilike(needle),
            Assignment.description.ilike(needle),
        ))

    sort_column = getattr(Assignment, sort)
    sort_column = sort_column.asc() if order == "asc" else sort_column.desc()
    stmt = select(Assignment).options(
            selectinload(Assignment.attachments),
            selectinload(Assignment.sources),
        ).order_by(sort_column)
    count_stmt = select(func.count(Assignment.id))
    if filters:
        stmt = stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)
    if page is not None or search:
        effective_page = page or 1
        stmt = stmt.offset((effective_page - 1) * page_size).limit(page_size)

    result = await db.execute(stmt)
    items = list(result.scalars().unique().all())
    if page is None and not search:
        return items
    total = (await db.execute(count_stmt)).scalar_one()
    return page_result(items, total, page or 1, page_size)


@router.post("", response_model=AssignmentOut, status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_role("moderator"))])
async def create_assignment(
    body: AssignmentCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    if body.status != AssignmentStatus.PENDING_REVIEW:
        raise HTTPException(status_code=422, detail="New assignments must start in pending review")
    repo = AssignmentRepository(db)
    assignment = await repo.create_assignment(
        course_code=body.course_code,
        course_title=body.course_title,
        title=body.title,
        description=body.description,
        questions=body.questions,
        deadline_at=body.deadline_at,
        deadline_clarification_needed=body.deadline_clarification_needed,
        submission_instructions=body.submission_instructions,
        target_group_jid=await class_group_for_course(db, body.course_code),
    )
    actor = actor_from_request(request)
    await repo.log_audit(assignment.id, "created", actor_jid=actor)
    await record_admin_event(db, actor=actor, action="assignment.created", entity_type="assignment", entity_id=assignment.id)
    await db.commit()
    return await repo.get_by_id(assignment.id)


@router.patch("/{assignment_id}", response_model=AssignmentOut, dependencies=[Depends(require_role("moderator"))])
async def update_assignment(
    assignment_id: str,
    body: AssignmentUpdate,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    if body.status is not None:
        raise HTTPException(status_code=422, detail="Change assignment status through the review actions")
    repo = AssignmentRepository(db)
    assignment = await repo.get_by_id_or_short_code(assignment_id)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    updates = body.model_dump(exclude_unset=True, exclude={"status"})
    previous = {key: getattr(assignment, key) for key in updates}
    previous = jsonable_encoder(previous)
    updates = jsonable_encoder(updates)
    if "course_code" in updates:
        updates["course_code"] = updates["course_code"].strip().upper()
    for key, value in updates.items():
        setattr(assignment, key, value)
    actor = actor_from_request(request)
    await repo.log_audit(assignment.id, "updated", actor_jid=actor, previous_state=previous, new_state=updates)
    await record_admin_event(db, actor=actor, action="assignment.updated", entity_type="assignment", entity_id=assignment.id, details={"fields": sorted(updates)})
    await db.commit()
    return await repo.get_by_id(assignment.id)


@router.get("/attachments/{attachment_id}/download")
async def download_attachment(attachment_id: str, db: AsyncSession = Depends(get_db)):
    """Stream an original attachment through the API so storage buckets can stay private."""
    from backend.app.integrations.storage.factory import get_storage_provider
    from backend.app.models.attachment import Attachment

    attachment = await db.get(Attachment, attachment_id)
    if attachment is None:
        raise HTTPException(status_code=404, detail="Attachment not found")
    data = await get_storage_provider().read_file(attachment.storage_path)
    if data is None:
        raise HTTPException(status_code=404, detail="The stored file is missing")
    safe_name = "".join(c if c.isalnum() or c in "._- " else "_" for c in attachment.file_name)[:120] or "attachment"
    return Response(
        content=data,
        media_type=attachment.mime_type or "application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"', "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store"},
    )


def get_draft_service() -> DraftService:
    return _draft_service


async def _assignment_or_404(db: AsyncSession, assignment_id: str) -> Assignment:
    assignment = await AssignmentRepository(db).get_by_id_or_short_code(assignment_id)
    if not assignment:
        raise HTTPException(status_code=404, detail="Assignment not found")
    return assignment


@router.get("/{assignment_id}/draft")
async def get_draft(assignment_id: str, db: AsyncSession = Depends(get_db), service: DraftService = Depends(get_draft_service)):
    draft = await service.existing(db, await _assignment_or_404(db, assignment_id))
    return {"draft": {"content": draft.content, "created_at": draft.updated_at} if draft else None}


@router.post("/{assignment_id}/draft", dependencies=[Depends(require_role("moderator"))])
async def write_draft(assignment_id: str, request: Request, db: AsyncSession = Depends(get_db),
                      service: DraftService = Depends(get_draft_service)):
    assignment = await _assignment_or_404(db, assignment_id)
    try:
        draft = await service.get_or_create(db, assignment, actor_from_request(request))
    except DraftError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    return {"draft": {"content": draft.content, "created_at": draft.updated_at}}


@router.get("/{assignment_id}/draft.docx")
async def download_draft(assignment_id: str, db: AsyncSession = Depends(get_db), service: DraftService = Depends(get_draft_service)):
    assignment = await _assignment_or_404(db, assignment_id)
    draft = await service.existing(db, assignment)
    if draft is None:
        raise HTTPException(status_code=404, detail="No draft has been written yet")
    return Response(
        content=build_docx(assignment, draft.content), media_type=DOCX_MIME,
        headers={"Content-Disposition": f'attachment; filename="{file_name(assignment)}"', "Cache-Control": "private, no-store"},
    )


@router.get("/{assignment_id}", response_model=AssignmentOut)
async def get_assignment(
    assignment_id: str,
    db: AsyncSession = Depends(get_db),
):
    repo = AssignmentRepository(db)
    assignment = await repo.get_by_id_or_short_code(assignment_id)
    if not assignment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Assignment '{assignment_id}' not found",
        )
    return assignment


@router.post("/{assignment_id}/approve", dependencies=[Depends(require_role("moderator"))])
async def approve_assignment(
    assignment_id: str,
    request: Request,
    body: AdminApprovalRequest = AdminApprovalRequest(),
    db: AsyncSession = Depends(get_db),
    review_service: ReviewService = Depends(get_review_service),
):
    repo = AssignmentRepository(db)
    notif_repo = NotificationRepository(db)
    actor = actor_from_request(request)
    try:
        success, message = await review_service.approve_assignment(
            identifier=assignment_id,
            admin_jid=actor,
            assignment_repo=repo,
            notification_repo=notif_repo,
            notes=body.notes,
        )
    except Exception as exc:
        await db.rollback()
        logger.exception(f"Approval of {assignment_id} failed: {type(exc).__name__}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Approval failed. Try again.")
    if not success:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)
    try:
        await record_admin_event(db, actor=actor, action="assignment.approved", entity_type="assignment", entity_id=assignment_id, details={"notes": body.notes} if body.notes else {})
        await db.commit()
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Approval recorded but audit/commit failed: {exc}")
    return {"success": True, "message": message}


@router.post("/{assignment_id}/reject", dependencies=[Depends(require_role("moderator"))])
async def reject_assignment(
    assignment_id: str,
    request: Request,
    body: AdminRejectionRequest = AdminRejectionRequest(),
    db: AsyncSession = Depends(get_db),
    review_service: ReviewService = Depends(get_review_service),
):
    repo = AssignmentRepository(db)
    success, message = await review_service.reject_assignment(
        identifier=assignment_id,
        admin_jid=actor_from_request(request),
        assignment_repo=repo,
        reason=body.reason,
    )
    if not success:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=message)
    await record_admin_event(db, actor=actor_from_request(request), action="assignment.rejected", entity_type="assignment", entity_id=assignment_id, details={"reason": body.reason} if body.reason else {})
    await db.commit()
    return {"success": True, "message": message}
