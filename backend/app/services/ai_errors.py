"""Turns any exception from an AI call into a cause you can act on.

"All AI providers failed" says nothing. This says whether to wait (rate limit), top up (quota), fix a key (auth),
change the model (retired) or whether the provider simply had a bad moment (timeout, 5xx, network).
"""
import asyncio
import json
import re
from dataclasses import dataclass
from typing import Optional

import httpx

from backend.app.services.error_redaction import redact_error

RATE_LIMITED = "rate_limited"
QUOTA_EXHAUSTED = "quota_exhausted"
AUTH_FAILED = "auth_failed"
MODEL_UNAVAILABLE = "model_unavailable"
CONTENT_BLOCKED = "content_blocked"
TIMEOUT = "timeout"
NETWORK = "network"
SERVER_ERROR = "server_error"
BAD_RESPONSE = "bad_response"
BAD_REQUEST = "bad_request"
NOT_CONFIGURED = "not_configured"
CIRCUIT_OPEN = "circuit_open"
BUDGET_TIMEOUT = "budget_timeout"
UNKNOWN = "unknown"

# Problems that will not fix themselves: an admin has to act, so they are worth a WhatsApp alert.
NEEDS_ACTION = {QUOTA_EXHAUSTED, AUTH_FAILED, MODEL_UNAVAILABLE, NOT_CONFIGURED}

_QUOTA = re.compile(r"quota|insufficient[_ ]?(funds|balance|credit)|billing|credit|exceeded your current|payment|out of (credit|funds)|spending limit|resource_exhausted", re.I)
_MODEL = re.compile(r"model.{0,40}(not found|does not exist|deprecat|decommission|retired|unavailable|not supported|no longer)|(deprecat|decommission|retired).{0,40}model|unknown model|invalid model", re.I)
_RATE = re.compile(r"rate.?limit|too many requests|requests per|tpm|rpm|slow down|overloaded|capacity", re.I)
_AUTH = re.compile(r"api key|apikey|unauthori[sz]ed|invalid.{0,20}(key|token|credential)|permission|forbidden|authenticat", re.I)
_TOKEN = re.compile(r"\b(sk|rk|pk|gsk|xai|AIza)[-_A-Za-z0-9]{16,}")
_SAFETY = re.compile(r"safety|blocked|content.?filter|policy|prohibited", re.I)


@dataclass
class ErrorInfo:
    category: str
    http_status: Optional[int] = None
    message: str = ""
    retry_after: Optional[int] = None

    @property
    def needs_action(self) -> bool:
        return self.category in NEEDS_ACTION


def _body_text(response: Optional[httpx.Response]) -> str:
    if response is None:
        return ""
    try:
        data = response.json()
        err = data.get("error", data) if isinstance(data, dict) else data
        if isinstance(err, dict):
            return " ".join(str(err.get(k, "")) for k in ("message", "code", "type", "status"))
        return str(err)
    except (ValueError, json.JSONDecodeError):
        return (response.text or "")[:300]


def classify_error(exc: BaseException) -> ErrorInfo:
    """Best-effort cause of an AI failure. Never raises, and never includes the API key or prompt."""
    status: Optional[int] = None
    body = ""
    retry_after: Optional[int] = None
    response = getattr(exc, "response", None)
    if isinstance(exc, httpx.HTTPStatusError) or response is not None:
        status = getattr(response, "status_code", None)
        body = _body_text(response)
        header = getattr(response, "headers", {}).get("retry-after") if response is not None else None
        if header and str(header).isdigit():
            retry_after = int(header)
    text = f"{body} {exc}"

    if isinstance(exc, (asyncio.TimeoutError, httpx.TimeoutException)):
        category = TIMEOUT
    elif isinstance(exc, (httpx.ConnectError, httpx.RemoteProtocolError, httpx.NetworkError)):
        category = NETWORK
    elif status is not None:
        if _QUOTA.search(text) and status in (402, 403, 429, 400):
            category = QUOTA_EXHAUSTED
        elif status == 402:
            category = QUOTA_EXHAUSTED
        elif status == 429 or _RATE.search(body):
            category = RATE_LIMITED
        elif status in (401, 403) or (_AUTH.search(body) and status < 500):
            category = AUTH_FAILED
        elif status in (404, 410) or _MODEL.search(text):
            category = MODEL_UNAVAILABLE
        elif status >= 500:
            category = SERVER_ERROR
        elif _SAFETY.search(text):
            category = CONTENT_BLOCKED
        else:
            category = BAD_REQUEST
    elif isinstance(exc, (json.JSONDecodeError, KeyError, IndexError, TypeError, ValueError)) or type(exc).__name__ == "ValidationError":
        category = BAD_RESPONSE
    elif "api key is missing" in text.lower():
        category = NOT_CONFIGURED
    elif _QUOTA.search(text):
        category = QUOTA_EXHAUSTED
    elif _MODEL.search(text):
        category = MODEL_UNAVAILABLE
    elif _RATE.search(text):
        category = RATE_LIMITED
    elif _SAFETY.search(text):
        category = CONTENT_BLOCKED
    else:
        category = UNKNOWN

    detail = re.sub(r"\s+", " ", body).strip() or str(exc) or type(exc).__name__
    detail = _TOKEN.sub("[REDACTED]", detail)
    return ErrorInfo(category=category, http_status=status, message=(redact_error(f"{type(exc).__name__}: {detail}") or "")[:400], retry_after=retry_after)
