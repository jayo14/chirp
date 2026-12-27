from abc import ABC, abstractmethod
from typing import Optional
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo


class AIProvider(ABC):
    @abstractmethod
    async def classify_message(
        self,
        text: str,
        has_media: bool = False,
    ) -> AssignmentClassification:
        """
        Classifies incoming WhatsApp message into:
        'new_assignment', 'deadline_update', 'clarification', 'cancellation', or 'ordinary_conversation'.
        """
        pass

    @abstractmethod
    async def extract_assignment(
        self,
        text: str,
        media_base64: Optional[str] = None,
        mime_type: Optional[str] = None,
        extracted_doc_text: Optional[str] = None,
    ) -> ExtractedAssignmentInfo:
        """
        Extracts structured assignment information (course_code, title, description, questions, deadline, submission instructions).
        """
        pass

    async def generate_text(self, prompt: str) -> str:
        """Free-form writing, used for assignment drafts. Raises rather than inventing a stand-in."""
        raise NotImplementedError(f"{type(self).__name__} cannot write text")

    async def plan_workflow(self, goal: str, actions: dict[str, str]) -> list[str]:
        """Pick an ordered list of action names (keys of `actions`) that achieves `goal`."""
        raise NotImplementedError(f"{type(self).__name__} cannot plan workflows")
