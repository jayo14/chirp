import asyncio
import json

import httpx
import pytest

from backend.app.services.ai_errors import classify_error


def http_error(status, body=None, headers=None):
    request = httpx.Request("POST", "https://api.example.com/v1/chat/completions?key=SECRETKEY123")
    response = httpx.Response(status, json=body if body is not None else {}, headers=headers or {}, request=request)
    return httpx.HTTPStatusError("failed", request=request, response=response)


@pytest.mark.parametrize("status,body,expected", [
    (429, {"error": {"message": "Rate limit reached for requests per minute"}}, "rate_limited"),
    (429, {"error": {"message": "You exceeded your current quota, check billing"}}, "quota_exhausted"),
    (402, {"error": {"message": "Insufficient balance"}}, "quota_exhausted"),
    (401, {"error": {"message": "Invalid API key"}}, "auth_failed"),
    (403, {"error": {"message": "Forbidden"}}, "auth_failed"),
    (404, {"error": {"message": "The model `foo-1` does not exist"}}, "model_unavailable"),
    (400, {"error": {"message": "model has been deprecated"}}, "model_unavailable"),
    (503, {"error": {"message": "upstream down"}}, "server_error"),
    (400, {"error": {"message": "malformed"}}, "bad_request"),
])
def test_http_failures_are_sorted_by_cause(status, body, expected):
    assert classify_error(http_error(status, body)).category == expected


def test_retry_after_and_status_are_kept():
    info = classify_error(http_error(429, {"error": "slow down"}, {"retry-after": "30"}))
    assert info.http_status == 429 and info.retry_after == 30


def test_non_http_failures():
    assert classify_error(httpx.ReadTimeout("slow")).category == "timeout"
    assert classify_error(asyncio.TimeoutError()).category == "timeout"
    assert classify_error(httpx.ConnectError("refused")).category == "network"
    assert classify_error(json.JSONDecodeError("bad", "x", 0)).category == "bad_response"
    assert classify_error(KeyError("choices")).category == "bad_response"
    assert classify_error(RuntimeError("deepseek API key is missing")).category == "not_configured"
    assert classify_error(RuntimeError("???")).category == "unknown"


def test_needs_action_flags_only_problems_an_admin_must_fix():
    assert classify_error(http_error(402, {"error": "billing"})).needs_action
    assert classify_error(http_error(401, {})).needs_action
    assert not classify_error(http_error(503, {})).needs_action
    assert not classify_error(http_error(429, {"error": "rate limit"})).needs_action


def test_secrets_never_reach_the_message():
    # Gemini sends the key in the URL, and httpx prints the URL in its error text.
    request = httpx.Request("POST", "https://generativelanguage.googleapis.com/v1beta/models/m:generateContent?key=SECRETKEY123")
    response = httpx.Response(401, request=request)
    error = httpx.HTTPStatusError(f"Client error '401 Unauthorized' for url '{request.url}'", request=request, response=response)
    assert "SECRETKEY123" not in classify_error(error).message

    leaked = classify_error(RuntimeError("rejected token sk-abcdefghijklmnop1234567890 for account")).message
    assert "sk-abcdefghijklmnop1234567890" not in leaked
