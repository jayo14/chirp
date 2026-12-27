import logging
import asyncio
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

RETRYABLE_STATUS_CODES = {429, 502, 503, 504}


class OpenAICompatibleProvider(AIProvider):
    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
        provider_name: str = "openai",
        max_retries: int = 3,
        base_delay: float = 2.0,
        strict: bool = False,
    ):
        self.strict = strict
        self.api_key = api_key if api_key is not None else settings.AI_API_KEY
        self.model = model or settings.AI_MODEL or "gpt-4o-mini"
        self.base_url = (base_url or getattr(settings, "AI_BASE_URL", None) or "https://api.openai.com/v1").rstrip("/")
        self.provider_name = provider_name
        self.max_retries = max_retries
        self.base_delay = base_delay
        self.fallback = MockAIProvider()

    def _wait(self, attempt: int, status: int) -> float:
        """Backoff before a retry. A 429 waits briefly once (two seconds at most), then fails over."""
        wait = self.base_delay * (2 ** attempt)
        return min(wait, 2.0) if status == 429 else wait

    async def _post_with_retry(
        self,
        client: httpx.AsyncClient,
        url: str,
        payload: dict,
        headers: dict,
        timeout: float,
    ) -> httpx.Response:
        last_exc: Optional[Exception] = None
        for attempt in range(self.max_retries):
            try:
                res = await client.post(url, json=payload, headers=headers, timeout=timeout)
                if res.status_code in RETRYABLE_STATUS_CODES:
                    last_exc = httpx.HTTPStatusError(f"HTTP {res.status_code}", request=res.request, response=res)
                    if res.status_code == 429 and attempt >= 1:
                        break  # rate limits rarely clear in seconds: let the next provider in the chain answer instead
                    wait = self._wait(attempt, res.status_code)
                    logger.warning(
                        f"{self.provider_name} got {res.status_code}, retrying in {wait}s (attempt {attempt + 1}/{self.max_retries})"
                    )
                    await asyncio.sleep(wait)
                    continue
                res.raise_for_status()
                return res
            except httpx.HTTPStatusError as e:
                e.chirp_attempts = attempt + 1
                if e.response.status_code in RETRYABLE_STATUS_CODES:
                    if e.response.status_code == 429 and attempt >= 1:
                        last_exc = e
                        break
                    wait = self._wait(attempt, e.response.status_code)
                    last_exc = e
                    logger.warning(
                        f"{self.provider_name} HTTP {e.response.status_code}, retrying in {wait}s (attempt {attempt + 1}/{self.max_retries})"
                    )
                    await asyncio.sleep(wait)
                    continue
                raise
            except (httpx.ConnectError, httpx.ReadTimeout, httpx.RemoteProtocolError) as e:
                last_exc = e
                wait = self.base_delay * (2 ** attempt)
                logger.warning(
                    f"{self.provider_name} connection error, retrying in {wait}s (attempt {attempt + 1}/{self.max_retries}): {e}"
                )
                await asyncio.sleep(wait)
                continue
        if last_exc:
            last_exc.chirp_attempts = getattr(last_exc, "chirp_attempts", None) or attempt + 1
            raise last_exc
        raise AIExtractionException(f"{self.provider_name} request failed after {self.max_retries} retries")

    async def generate_text(self, prompt: str) -> str:
        if not self.api_key:
            raise AIExtractionException(f"{self.provider_name} API key is missing")
        payload = {"model": self.model, "messages": [{"role": "user", "content": prompt}]}
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=50.0) as client:
                res = await client.post(f"{self.base_url}/chat/completions", json=payload, headers=headers)
                res.raise_for_status()
            data = res.json()
            text = (data["choices"][0]["message"]["content"] or "").strip()
            if not text:
                raise ValueError("empty answer")
        except Exception as e:
            await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_draft",
                success=False, latency_ms=round((time.perf_counter() - started) * 1000), error=e, prompt_chars=len(prompt))
            raise AIExtractionException(f"{self.provider_name} could not write the draft") from None
        usage = data.get("usage") or {}
        await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_draft", success=True,
            prompt_chars=len(prompt), latency_ms=round((time.perf_counter() - started) * 1000),
            input_tokens=usage.get("prompt_tokens", usage.get("input_tokens")),
            output_tokens=usage.get("completion_tokens", usage.get("output_tokens")))
        return text

    async def classify_message(
        self,
        text: str,
        has_media: bool = False,
    ) -> AssignmentClassification:
        if not self.api_key:
            if self.strict:
                await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_classification", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException(f"{self.provider_name} API key is missing")
            return await self.fallback.classify_message(text, has_media)

        prompt = f"""
Classify this WhatsApp message:
Message: \"\"\"{text}\"\"\"
Has Media: {has_media}

Return ONLY a JSON object:
{{
  "is_assignment_candidate": true or false,
  "classification_type": "new_assignment" | "deadline_update" | "clarification" | "cancellation" | "ordinary_conversation",
  "confidence": 0.95,
  "related_course_code": "e.g. CSC 301 or null",
  "reasoning": "brief explanation"
}}
"""
        prompt = await apply_admin_prompt("assignment_classification", prompt)
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": [{"role": "user", "content": prompt}],
            "response_format": {"type": "json_object"},
        }

        started = time.perf_counter()
        usage = {}
        try:
            timeout = 20.0
            async with httpx.AsyncClient(timeout=timeout) as client:
                res = await self._post_with_retry(
                    client, f"{self.base_url}/chat/completions", payload, headers, timeout
                )
                data = res.json()
                usage = data.get("usage") or {}
                content = data["choices"][0]["message"]["content"]
                parsed = parse_clean_json(content)
                result = AssignmentClassification(**parsed)
                await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_classification",
                    success=True, prompt_chars=len(prompt or ""), latency_ms=round((time.perf_counter() - started) * 1000),
                    input_tokens=usage.get("prompt_tokens", usage.get("input_tokens")),
                    output_tokens=usage.get("completion_tokens", usage.get("output_tokens")))
                return result
        except Exception as e:
            await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_classification",
                success=False, latency_ms=round((time.perf_counter() - started) * 1000),
                error=e, attempts=getattr(e, "chirp_attempts", 1), prompt_chars=len(prompt or ""),
                input_tokens=usage.get("prompt_tokens", usage.get("input_tokens")),
                output_tokens=usage.get("completion_tokens", usage.get("output_tokens")))
            logger.error("%s classification failed (%s)", self.provider_name, type(e).__name__)
            if self.strict or settings.APP_ENV in ["production", "staging"] or settings.AI_PROVIDER != "mock":
                raise AIExtractionException(f"{self.provider_name} classification failed") from None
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
                await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_extraction", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException(f"{self.provider_name} API key is missing")
            if settings.APP_ENV in ["production", "staging"]:
                await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_extraction", success=False,
                    latency_ms=0, error=RuntimeError("API key is missing"))
                raise AIExtractionException("AI_API_KEY is required in production environment.")
            return await self.fallback.extract_assignment(
                text, media_base64, mime_type, extracted_doc_text
            )

        text_prompt = (
            f"Extract assignment details in Africa/Lagos timezone.\n"
            f"Text: {text}\nDocument: {extracted_doc_text or ''}\n"
            "Output ONLY a valid JSON object with fields: course_code, course_title, assignment_title, "
            "Give deadline_iso as YYYY-MM-DD, adding HH:MM only if the message states a time; never invent one. "
            "description, questions, deadline_iso, deadline_clarification_needed, submission_instructions, "
            "confidence, notes_or_warnings."
        )
        text_prompt = await apply_admin_prompt("assignment_extraction", text_prompt)

        if media_base64 and mime_type and mime_type.startswith("image/"):
            message_content = [
                {"type": "text", "text": text_prompt},
                {"type": "image_url", "image_url": {"url": f"data:{mime_type};base64,{media_base64}"}},
            ]
        else:
            message_content = text_prompt

        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.model,
            "messages": [{"role": "user", "content": message_content}],
            "response_format": {"type": "json_object"},
        }

        started = time.perf_counter()
        usage = {}
        try:
            timeout = 30.0
            async with httpx.AsyncClient(timeout=timeout) as client:
                res = await self._post_with_retry(
                    client, f"{self.base_url}/chat/completions", payload, headers, timeout
                )
                data = res.json()
                usage = data.get("usage") or {}
                content = data["choices"][0]["message"]["content"]
                parsed = parse_clean_json(content)
                result = ExtractedAssignmentInfo(**parsed)
                await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_extraction",
                    success=True, prompt_chars=len(text_prompt or ""), latency_ms=round((time.perf_counter() - started) * 1000),
                    input_tokens=usage.get("prompt_tokens", usage.get("input_tokens")),
                    output_tokens=usage.get("completion_tokens", usage.get("output_tokens")))
                return result
        except Exception as e:
            await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="assignment_extraction",
                success=False, latency_ms=round((time.perf_counter() - started) * 1000),
                error=e, attempts=getattr(e, "chirp_attempts", 1), prompt_chars=len(text_prompt or ""),
                input_tokens=usage.get("prompt_tokens", usage.get("input_tokens")),
                output_tokens=usage.get("completion_tokens", usage.get("output_tokens")))
            logger.error("%s extraction failed (%s)", self.provider_name, type(e).__name__)
            if self.strict or settings.APP_ENV in ["production", "staging"] or settings.AI_PROVIDER != "mock":
                raise AIExtractionException(f"{self.provider_name} extraction failed") from None
            return await self.fallback.extract_assignment(
                text, media_base64, mime_type, extracted_doc_text
            )

    async def plan_workflow(self, goal: str, actions: dict[str, str]) -> list[str]:
        if not self.api_key:
            await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="workflow_planning", success=False,
                latency_ms=0, error=RuntimeError("API key is missing"))
            raise AIExtractionException(f"{self.provider_name} API key is missing")
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        payload = {
            "model": self.model,
            "messages": [{"role": "user", "content": planning_prompt(goal, actions)}],
            "response_format": {"type": "json_object"},
        }
        started = time.perf_counter()
        usage: dict = {}
        prompt_chars = len(payload["messages"][0]["content"])
        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                res = await self._post_with_retry(client, f"{self.base_url}/chat/completions", payload, headers, 30.0)
            data = res.json()
            usage = data.get("usage") or {}
            steps = parse_plan(data["choices"][0]["message"]["content"], actions)
        except Exception as e:
            await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="workflow_planning",
                success=False, latency_ms=round((time.perf_counter() - started) * 1000),
                input_tokens=usage.get("prompt_tokens"), output_tokens=usage.get("completion_tokens"),
                error=e, attempts=getattr(e, "chirp_attempts", 1), prompt_chars=prompt_chars)
            raise
        await record_ai_provider_call(provider=self.provider_name, model=self.model, feature="workflow_planning",
            success=True, latency_ms=round((time.perf_counter() - started) * 1000),
            input_tokens=usage.get("prompt_tokens"), output_tokens=usage.get("completion_tokens"), prompt_chars=prompt_chars)
        return steps
