import logging
import time
from typing import Optional
import httpx
from backend.app.core.config import settings
from backend.app.core.exceptions import AIExtractionException
from backend.app.schemas.assignment import AssignmentClassification, ExtractedAssignmentInfo
from backend.app.integrations.ai.base import AIProvider
from backend.app.integrations.ai.mock import MockAIProvider
from backend.app.integrations.ai.planning import parse_plan, planning_prompt
from backend.app.integrations.ai.json_utils import parse_clean_json
from backend.app.services.ai_usage_context import apply_admin_prompt, record_ai_provider_call

logger = logging.getLogger(__name__)


class GeminiAIProvider(AIProvider):
    def __init__(self, api_key: Optional[str] = None, model: Optional[str] = None, strict: bool = False):
        self.strict = strict
        self.api_key = api_key if api_key is not None else settings.AI_API_KEY
        self.model = model or settings.AI_MODEL or "gemini-2.5-flash"
        self.fallback = MockAIProvider()

    async def classify_message(
        self,
        text: str,
        has_media: bool = False,
    ) -> AssignmentClassification:
        if not self.api_key:
            if self.strict:
                await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_classification", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException("Gemini API key is missing")
            if settings.APP_ENV in ["production", "staging"]:
                await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_classification", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException("AI_API_KEY is required in production environment.")
            return await self.fallback.classify_message(text, has_media)

        prompt = f"""
You are an academic assistant for university students.
Classify the following WhatsApp message into one of these categories:
- new_assignment: Announces a new university assignment/homework/term paper/project.
- deadline_update: Extends or changes an existing assignment deadline.
- clarification: Provides clarification or additional questions for an existing assignment.
- cancellation: Cancels an assignment.
- ordinary_conversation: General chatter, greetings, questions between students, banter, etc.

Message text:
\"\"\"{text}\"\"\"

Has media attachment: {has_media}

Return ONLY a valid JSON object matching this schema:
{{
  "is_assignment_candidate": true or false,
  "classification_type": "new_assignment" | "deadline_update" | "clarification" | "cancellation" | "ordinary_conversation",
  "confidence": float between 0.0 and 1.0,
  "related_course_code": "e.g. CSC 301 or null",
  "reasoning": "brief explanation"
}}
"""
        prompt = await apply_admin_prompt("assignment_classification", prompt)
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"

        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"response_mime_type": "application/json"},
        }

        started = time.perf_counter()
        usage = {}
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                res = await client.post(url, json=payload)
                res.raise_for_status()
                data = res.json()
                usage = data.get("usageMetadata") or {}
                raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = parse_clean_json(raw_text)
                result = AssignmentClassification(**parsed)
                await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_classification", success=True, prompt_chars=len(prompt or ""),
                    latency_ms=round((time.perf_counter() - started) * 1000),
                    input_tokens=usage.get("promptTokenCount"), output_tokens=usage.get("candidatesTokenCount"))
                return result
        except Exception as e:
            await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_classification",
                success=False, latency_ms=round((time.perf_counter() - started) * 1000),
                error=e, attempts=getattr(e, "chirp_attempts", 1), prompt_chars=len(prompt or ""),
                input_tokens=usage.get("promptTokenCount"), output_tokens=usage.get("candidatesTokenCount"))
            logger.error("Gemini API classification failed (%s)", type(e).__name__)
            if self.strict or settings.APP_ENV in ["production", "staging"] or settings.AI_PROVIDER != "mock":
                raise AIExtractionException("Gemini AI classification failed") from None
            return await self.fallback.classify_message(text, has_media)

    async def extract_assignment(
        self,
        text: str,
        media_base64: Optional[str] = None,
        mime_type: Optional[str] = None,
        extracted_doc_text: Optional[str] = None,
    ) -> ExtractedAssignmentInfo:
        if not self.api_key:
            if self.strict:
                await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_extraction", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException("Gemini API key is missing")
            if settings.APP_ENV in ["production", "staging"]:
                await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_extraction", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException("AI_API_KEY is required in production environment.")
            return await self.fallback.extract_assignment(
                text, media_base64, mime_type, extracted_doc_text
            )

        prompt = f"""
You are an academic assistant. Extract structured assignment details from the provided message and/or attachment.
All dates/times should be interpreted for university students in Nigeria (timezone Africa/Lagos).

Message text:
\"\"\"{text}\"\"\"

Extracted Document Text (if any):
\"\"\"{extracted_doc_text or ''}\"\"\"

Do NOT invent missing deadlines, course codes or questions.
If deadline is missing or ambiguous, set deadline_clarification_needed to true and deadline_iso to null.
If only a date is given, deadline_iso is YYYY-MM-DD with no time. Never invent a time.

Return ONLY a valid JSON object matching this schema:
{{
  "course_code": "e.g. CSC 301",
  "course_title": "e.g. Data Structures or null",
  "assignment_title": "Short descriptive title",
  "description": "General instructions and scope",
  "questions": ["Question 1...", "Question 2..."],
  "deadline_iso": "YYYY-MM-DD, YYYY-MM-DD HH:MM only if a time is stated, or null",
  "deadline_clarification_needed": true or false,
  "submission_instructions": "e.g. submit hardcopy or portal, or null",
  "confidence": 0.95,
  "notes_or_warnings": "any note about readability or missing details"
}}
"""
        prompt = await apply_admin_prompt("assignment_extraction", prompt)
        parts = []
        # Support both image formats and native PDF vision in Gemini
        if media_base64 and mime_type and (mime_type.startswith("image/") or mime_type == "application/pdf"):
            parts.append({
                "inline_data": {
                    "mime_type": mime_type,
                    "data": media_base64,
                }
            })
        parts.append({"text": prompt})

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent?key={self.api_key}"
        payload = {
            "contents": [{"parts": parts}],
            "generationConfig": {"response_mime_type": "application/json"},
        }

        started = time.perf_counter()
        usage = {}
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                res = await client.post(url, json=payload)
                res.raise_for_status()
                data = res.json()
                usage = data.get("usageMetadata") or {}
                raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
                parsed = parse_clean_json(raw_text)
                result = ExtractedAssignmentInfo(**parsed)
                await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_extraction", success=True, prompt_chars=len(prompt or ""),
                    latency_ms=round((time.perf_counter() - started) * 1000),
                    input_tokens=usage.get("promptTokenCount"), output_tokens=usage.get("candidatesTokenCount"))
                return result
        except Exception as e:
            await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_extraction",
                success=False, latency_ms=round((time.perf_counter() - started) * 1000),
                error=e, attempts=getattr(e, "chirp_attempts", 1), prompt_chars=len(prompt or ""),
                input_tokens=usage.get("promptTokenCount"), output_tokens=usage.get("candidatesTokenCount"))
            logger.error("Gemini API extraction failed (%s)", type(e).__name__)
            if self.strict or settings.APP_ENV in ["production", "staging"] or settings.AI_PROVIDER != "mock":
                raise AIExtractionException("Gemini AI extraction failed") from None
            return await self.fallback.extract_assignment(
                text, media_base64, mime_type, extracted_doc_text
            )

    async def generate_text(self, prompt: str) -> str:
        if not self.api_key:
            raise AIExtractionException("Gemini API key is missing")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        payload = {"contents": [{"parts": [{"text": prompt}]}]}
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=50.0) as client:
                res = await client.post(url, json=payload, headers={"x-goog-api-key": self.api_key})
                res.raise_for_status()
            data = res.json()
            text = "".join(p.get("text", "") for p in data["candidates"][0]["content"]["parts"]).strip()
            if not text:
                raise ValueError("empty answer")
        except Exception as e:
            await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_draft", success=False,
                latency_ms=round((time.perf_counter() - started) * 1000), error=e, prompt_chars=len(prompt))
            raise AIExtractionException("Gemini could not write the draft") from None
        usage = data.get("usageMetadata") or {}
        await record_ai_provider_call(provider="gemini", model=self.model, feature="assignment_draft", success=True,
            prompt_chars=len(prompt), latency_ms=round((time.perf_counter() - started) * 1000),
            input_tokens=usage.get("promptTokenCount"), output_tokens=usage.get("candidatesTokenCount"))
        return text

    async def plan_workflow(self, goal: str, actions: dict[str, str]) -> list[str]:
        if not self.api_key:
            await record_ai_provider_call(provider="gemini", model=self.model, feature="workflow_planning", success=False,
                latency_ms=0, error=RuntimeError("API key is missing"))
            raise AIExtractionException("Gemini API key is missing")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        payload = {
            "contents": [{"parts": [{"text": planning_prompt(goal, actions)}]}],
            "generationConfig": {"response_mime_type": "application/json"},
        }
        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(url, json=payload, headers={"x-goog-api-key": self.api_key})
            res.raise_for_status()
        return parse_plan(res.json()["candidates"][0]["content"]["parts"][0]["text"], actions)
