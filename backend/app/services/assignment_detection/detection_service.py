import re
import logging
from typing import Optional
from backend.app.schemas.assignment import AssignmentClassification
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.factory import get_ai_provider

logger = logging.getLogger(__name__)


class DetectionService:
    def __init__(self, ai_provider: Optional[AIProvider] = None):
        self.ai_provider = ai_provider or get_ai_provider()

    async def detect_assignment_intent(
        self,
        text: str,
        has_media: bool = False,
    ) -> AssignmentClassification:
        """
        Determines whether an incoming message is an assignment announcement,
        an update to an existing assignment, or an ordinary discussion.
        """
        if not text and not has_media:
            return AssignmentClassification(
                is_assignment_candidate=False,
                classification_type="ordinary_conversation",
                confidence=1.0,
                reasoning="Empty message without text or media",
            )

        return await self.ai_provider.classify_message(text=text, has_media=has_media)


_RELEVANCE_TERMS = (
    "assignment", "homework", "take-home", "take home", "deadline", "due", "submit",
    "submission", "project", "quiz", "test", "exercise", "worksheet", "handout",
    "report", "essay", "presentation", "cancel", "postpone", "extended", "moved to",
    "call off", "reschedul", "question",
)
_COURSE_CODE = re.compile(r"\b[A-Za-z]{2,4}\s*\d{3,4}\b")


def looks_relevant(text: Optional[str]) -> bool:
    """Cheap pre-filter so ordinary chat never costs an AI call or leaves the server."""
    if not text:
        return False
    lower = text.lower()
    return any(term in lower for term in _RELEVANCE_TERMS) or bool(_COURSE_CODE.search(text))
