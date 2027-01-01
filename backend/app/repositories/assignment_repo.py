from datetime import datetime, timezone, timedelta
from typing import List, Optional, Set
from sqlalchemy import select, and_, or_, true, update
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.models.assignment import Assignment, AssignmentStatus
from backend.app.models.source import AssignmentSource
from backend.app.models.attachment import Attachment
from backend.app.models.review import ReviewQueue, ReviewStatus
from backend.app.models.audit import AssignmentAuditLog


class AssignmentRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def get_by_id(self, assignment_id: str) -> Optional[Assignment]:
        stmt = (
            select(Assignment)
            .where(Assignment.id == assignment_id)
            .options(
                selectinload(Assignment.attachments),
                selectinload(Assignment.sources),
                selectinload(Assignment.review_records),
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_short_code(self, short_code: str) -> Optional[Assignment]:
        code = short_code.strip().upper()
        stmt = (
            select(Assignment)
            .where(Assignment.short_code == code)
            .options(
                selectinload(Assignment.attachments),
                selectinload(Assignment.sources),
                selectinload(Assignment.review_records),
            )
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_or_short_code(self, identifier: str) -> Optional[Assignment]:
        clean = identifier.strip()
        if len(clean) <= 10:
            found = await self.get_by_short_code(clean)
            if found:
                return found
        return await self.get_by_id(clean)

    async def is_source_processed(self, message_id: str, chat_jid: str) -> bool:
        stmt = select(AssignmentSource.id).where(
            and_(
                AssignmentSource.message_id == message_id,
                AssignmentSource.chat_jid == chat_jid,
            )
        )
        result = await self.session.execute(stmt)
        return result.first() is not None  # a message can link to several assignments

    async def find_recent_pending_from_sender(
        self,
        sender_jid: str,
        chat_jid: str,
        window_seconds: int = 10,
    ) -> Optional[Assignment]:
        cutoff = datetime.now(timezone.utc) - timedelta(seconds=window_seconds)
        stmt = (
            select(Assignment)
            .join(AssignmentSource, Assignment.id == AssignmentSource.assignment_id)
            .where(
                and_(
                    AssignmentSource.sender_jid == sender_jid,
                    AssignmentSource.chat_jid == chat_jid,
                    AssignmentSource.created_at >= cutoff,
                    Assignment.status == AssignmentStatus.PENDING_REVIEW,
                )
            )
            .options(
                selectinload(Assignment.attachments),
                selectinload(Assignment.sources),
                selectinload(Assignment.review_records),
            )
            .order_by(AssignmentSource.created_at.desc())
            .limit(1)
        )
        res = await self.session.execute(stmt)
        return res.scalar_one_or_none()

    async def find_same_message(
        self, *, text: str, target_group_jid: Optional[str], deadline_at: Optional[datetime], days: int = 7,
    ) -> Optional[Assignment]:
        """A live assignment for the same class that was saved from these very words, whoever sent them.

        A different deadline means new work ("due Monday" sent again a week later), and short texts are too
        generic to match on.
        """
        def words(value: Optional[str]) -> str:
            return " ".join((value or "").split()).casefold()

        def instant(value: Optional[datetime]) -> Optional[datetime]:
            return value.replace(tzinfo=None) if value else None  # SQLite hands back naive UTC

        wanted = words(text)
        if len(wanted) < 30:
            return None
        stmt = (
            select(Assignment, AssignmentSource.raw_text)
            .join(AssignmentSource, Assignment.id == AssignmentSource.assignment_id)
            .where(
                Assignment.target_group_jid == target_group_jid,
                Assignment.status.in_([
                    AssignmentStatus.PENDING_REVIEW, AssignmentStatus.APPROVED,
                    AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED,
                ]),
                AssignmentSource.created_at >= datetime.now(timezone.utc) - timedelta(days=days),
            )
            .order_by(AssignmentSource.created_at.desc())
        )
        for assignment, raw_text in (await self.session.execute(stmt)).all():
            if words(raw_text) == wanted and (deadline_at is None or instant(assignment.deadline_at) == instant(deadline_at)):
                return assignment
        return None

    async def mark_overdue_assignments(self, now: datetime) -> int:
        """
        Transitions assignments past their deadline from PUBLISHED or UPDATED to OVERDUE.
        Preserves assignment records permanently per PRD section 5.
        """
        stmt = (
            update(Assignment)
            .where(
                and_(
                    Assignment.deadline_at.isnot(None),
                    Assignment.deadline_at <= now,
                    Assignment.status.in_([AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED]),
                )
            )
            .values(status=AssignmentStatus.OVERDUE)
            # 'fetch' avoids in-Python datetime comparison, which fails on naive SQLite values.
            .execution_options(synchronize_session="fetch")
        )
        res = await self.session.execute(stmt)
        await self.session.flush()
        return res.rowcount

    async def create_source(
        self,
        message_id: str,
        chat_jid: str,
        sender_jid: str,
        sender_name: Optional[str],
        is_group: bool,
        is_forwarded: bool,
        raw_text: Optional[str],
        raw_caption: Optional[str],
        source_timestamp: Optional[datetime],
        assignment_id: Optional[str] = None,
    ) -> AssignmentSource:
        source = AssignmentSource(
            assignment_id=assignment_id,
            message_id=message_id,
            chat_jid=chat_jid,
            sender_jid=sender_jid,
            sender_name=sender_name,
            is_group=is_group,
            is_forwarded=is_forwarded,
            raw_text=raw_text,
            raw_caption=raw_caption,
            source_timestamp=source_timestamp,
        )
        self.session.add(source)
        await self.session.flush()
        return source

    async def create_assignment(
        self,
        course_code: str,
        course_title: Optional[str],
        title: str,
        description: str,
        questions: Optional[List[str]] = None,
        deadline_at: Optional[datetime] = None,
        deadline_clarification_needed: bool = False,
        submission_instructions: Optional[str] = None,
        target_group_jid: Optional[str] = None,
        status: AssignmentStatus = AssignmentStatus.PENDING_REVIEW,
    ) -> Assignment:
        assignment = Assignment(
            course_code=course_code.upper().strip(),
            course_title=course_title.strip() if course_title else None,
            title=title.strip(),
            description=description.strip(),
            questions=questions or [],
            deadline_at=deadline_at,
            deadline_clarification_needed=deadline_clarification_needed,
            submission_instructions=submission_instructions,
            target_group_jid=target_group_jid,
            status=status,
        )
        self.session.add(assignment)
        await self.session.flush()

        # Create review queue entry
        review_entry = ReviewQueue(
            assignment_id=assignment.id,
            status=ReviewStatus.PENDING,
        )
        self.session.add(review_entry)
        await self.session.flush()

        return assignment

    async def add_attachment(
        self,
        assignment_id: Optional[str],
        source_id: Optional[str],
        file_name: str,
        file_url: str,
        storage_path: str,
        mime_type: str,
        file_size: Optional[int] = None,
        extracted_text: Optional[str] = None,
    ) -> Attachment:
        attachment = Attachment(
            assignment_id=assignment_id,
            source_id=source_id,
            file_name=file_name,
            file_url=file_url,
            storage_path=storage_path,
            mime_type=mime_type,
            file_size=file_size,
            extracted_text=extracted_text,
        )
        self.session.add(attachment)
        await self.session.flush()
        return attachment

    async def log_audit(
        self,
        assignment_id: str,
        action: str,
        actor_jid: Optional[str] = None,
        previous_state: Optional[dict] = None,
        new_state: Optional[dict] = None,
    ) -> AssignmentAuditLog:
        log = AssignmentAuditLog(
            assignment_id=assignment_id,
            action=action,
            actor_jid=actor_jid,
            previous_state=previous_state,
            new_state=new_state,
        )
        self.session.add(log)
        await self.session.flush()
        return log

    async def list_pending_reviews(self) -> List[Assignment]:
        stmt = (
            select(Assignment)
            .where(Assignment.status == AssignmentStatus.PENDING_REVIEW)
            .options(
                selectinload(Assignment.attachments),
                selectinload(Assignment.sources),
            )
            .order_by(Assignment.created_at.desc())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def list_stale_pending(self, cutoff: datetime) -> List[Assignment]:
        """Cards nobody has touched since `cutoff` and that still wait for a yes or no."""
        rows = (await self.session.execute(
            select(Assignment)
            .where(Assignment.status == AssignmentStatus.PENDING_REVIEW)
            .options(selectinload(Assignment.review_records))
        )).scalars().all()

        def last_touched(a: Assignment) -> datetime:
            stamp = a.updated_at or a.created_at
            return stamp if stamp.tzinfo else stamp.replace(tzinfo=timezone.utc)
        return [a for a in rows if last_touched(a) <= cutoff]

    async def list_awaiting_deadline(self, class_scope: Optional[set] = None) -> List[Assignment]:
        """Assignments saved for review that still have no usable deadline, newest first."""
        rows = (await self.session.execute(
            select(Assignment)
            .where(Assignment.status == AssignmentStatus.PENDING_REVIEW)
            .options(selectinload(Assignment.attachments), selectinload(Assignment.sources))
            .order_by(Assignment.created_at.desc())
        )).scalars().all()
        return [
            a for a in rows
            if (a.deadline_at is None or a.deadline_clarification_needed)
            and (class_scope is None or a.target_group_jid in class_scope)
        ]

    async def list_active_upcoming(self, now: datetime, class_scope: Optional[Set[str]] = None) -> List[Assignment]:
        """Approved work that is not due yet. With a class_scope, only what was set for those WhatsApp groups.

        An assignment with no group of its own belongs to the default class group, as it does when it is published.
        """
        in_class = true()
        if class_scope is not None:
            in_class = Assignment.target_group_jid.in_(class_scope)
            if settings.CLASS_GROUP_JID in class_scope:
                in_class = or_(in_class, Assignment.target_group_jid.is_(None))
        stmt = (
            select(Assignment)
            .where(
                and_(
                    Assignment.status.in_([AssignmentStatus.APPROVED, AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED]),
                    or_(
                        Assignment.deadline_at >= now,
                        Assignment.deadline_at.is_(None),
                    ),
                    in_class,
                )
            )
            .options(selectinload(Assignment.attachments))
            .order_by(Assignment.deadline_at.asc().nulls_last())
        )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def recently_announced(self, group_jid: str, since: datetime, course_code: Optional[str] = None) -> Optional[Assignment]:
        """The assignment most recently announced or reminded in a group, optionally for one course."""
        rows = (await self.session.execute(
            select(Assignment).where(
                Assignment.target_group_jid == group_jid,
                Assignment.last_announced_at.is_not(None), Assignment.last_announced_at >= since,
                Assignment.last_announced_message_id.is_not(None),
                Assignment.status.in_([AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED]),
            ).order_by(Assignment.last_announced_at.desc())
        )).scalars().all()
        if course_code:
            wanted = course_code.replace(" ", "").upper()
            rows = [a for a in rows if a.course_code.replace(" ", "").upper() == wanted]
        return rows[0] if rows else None

    async def list_active_for_course(self, course_code: str, class_scope: Optional[Set[str]] = None) -> List[Assignment]:
        """Live work for a course, newest first. With a class_scope, only in those WhatsApp groups."""
        code = course_code.replace(" ", "").upper()
        rows = (await self.session.execute(
            select(Assignment).where(Assignment.status.in_([
                AssignmentStatus.APPROVED, AssignmentStatus.PUBLISHED, AssignmentStatus.UPDATED, AssignmentStatus.PENDING_REVIEW]))
            .order_by(Assignment.created_at.desc())
        )).scalars().all()
        return [
            a for a in rows if a.course_code.replace(" ", "").upper() == code
            and (class_scope is None or (a.target_group_jid or settings.CLASS_GROUP_JID) in class_scope)
        ]
