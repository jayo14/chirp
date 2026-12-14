"""Supported AI provider kinds, live model discovery, and model ranking."""
import re
from dataclasses import dataclass
from typing import Optional
from urllib.parse import urlsplit

import httpx


@dataclass(frozen=True)
class ProviderKind:
    kind: str
    label: str
    base_url: Optional[str]
    needs_base_url: bool = False


PROVIDER_KINDS: dict[str, ProviderKind] = {
    k.kind: k
    for k in [
        ProviderKind("openai", "OpenAI", "https://api.openai.com/v1"),
        ProviderKind("gemini", "Google Gemini", None),
        ProviderKind("deepseek", "DeepSeek", "https://api.deepseek.com/v1"),
        ProviderKind("openrouter", "OpenRouter", "https://openrouter.ai/api/v1"),
        ProviderKind("groq", "Groq", "https://api.groq.com/openai/v1"),
        ProviderKind("mistral", "Mistral", "https://api.mistral.ai/v1"),
        ProviderKind("together", "Together AI", "https://api.together.xyz/v1"),
        ProviderKind("xai", "xAI", "https://api.x.ai/v1"),
        # Free-tier providers that need only an API key (OpenAI-compatible endpoints).
        ProviderKind("nvidia", "NVIDIA NIM (free)", "https://integrate.api.nvidia.com/v1"),
        ProviderKind("cohere", "Cohere (free trial)", "https://api.cohere.ai/compatibility/v1"),
        ProviderKind("zhipu", "Z AI / Zhipu (free Flash models)", "https://open.bigmodel.cn/api/paas/v4"),
        ProviderKind("tokenharbor", "Token Harbor (free tier)", "https://tokenharbor.ai/v1"),
        ProviderKind("axforge", "AxForge (free 3M tokens/mo)", "https://api.axforge.ai/v1"),
        ProviderKind("vaaya", "Vaaya (free 200K tokens/day)", "https://vaaya.ai/api/llm/v1"),
        ProviderKind("runcrate", "Runcrate (free weekly allowance)", "https://api.runcrate.ai/v1"),
        # URL contains your account id: https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1
        ProviderKind("cloudflare", "Cloudflare Workers AI (free)", None, needs_base_url=True),
        ProviderKind("openai_compatible", "Custom (OpenAI-compatible)", None, needs_base_url=True),
    ]
}

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"

# Model ids that cannot do chat/JSON text generation.
_EXCLUDED = re.compile(
    r"embed|tts|whisper|audio|image|dall-e|moderation|realtime|transcribe|rerank|guard|imagen|veo|"
    r"learnlm|aqa|robotics|computer-use|search|speech|vision-preview|davinci|babbage|ada\b|"
    r"gemma-?\d*-?\d*b?-?it-?(?!.*)|sora|lyria|nano-banana|deep-research|code-?gecko|stable-diffusion|flux",
    re.I,
)
_VISION = re.compile(
    r"gemini|gpt-4o|gpt-4\.1|gpt-4-turbo|gpt-5|\bo[134]\b|o[134]-|claude|pixtral|vision|-vl|llava|"
    r"llama-?3\.2-.*(11|90)b|llama-?4|grok-.*(vision|[4-9])|mistral-(large|medium|small)-(latest|2[5-9])",
    re.I,
)


def validate_base_url(url: Optional[str]) -> Optional[str]:
    if not url:
        return None
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Base URL must be an http(s) URL")
    return url.strip().rstrip("/")


def effective_base_url(kind: str, base_url: Optional[str]) -> Optional[str]:
    spec = PROVIDER_KINDS[kind]
    if spec.needs_base_url and not base_url:
        raise ValueError("A base URL is required for custom providers")
    return base_url or spec.base_url


def is_usable_chat_model(model_id: str) -> bool:
    return not _EXCLUDED.search(model_id)


def supports_vision(model_id: str) -> bool:
    return bool(_VISION.search(model_id))


def score_model(model_id: str) -> int:
    """Suitability for Chirp: reliable structured JSON extraction at classroom scale.

    Balanced tier (flash/mini/sonnet/70B/chat) ranks first: strong enough for JSON
    extraction, fast and cheap. Flagships follow as stronger failover for hard
    inputs; lite/small models rank last. Newer versions and stable aliases get a
    small bonus; previews and dated snapshots a small penalty.
    """
    m = model_id.lower().split("/")[-1]
    if re.search(r"nano|lite|tiny|small|\b[0-9]b\b|-[1-8]b\b|haiku|instant|8b|7b|3b|1b", m) and not re.search(r"flash", m):
        tier = 55
    elif re.search(r"flash|(?<![a-z])mini|sonnet|chat|70b|medium|turbo|fast|v[34]\b|versatile|maverick|scout", m):
        tier = 100
    elif re.search(r"pro|opus|large|gpt-5|gpt-4o|gpt-4\.1|reasoner|r1\b|o[134]\b|grok", m):
        tier = 90
    else:
        tier = 70
    score = tier * 10
    undated = re.sub(r"\d{4}-\d{2}-\d{2}|\d{2}-\d{2}|-\d{4,}", "", m)
    versions = [float(v) for v in re.findall(r"(?<![\d.])(\d{1,2}(?:\.\d{1,2})?)(?![\d.]*[bB]\b)", undated) if float(v) < 20]
    if versions:
        score += int(min(versions[0], 10) * 12)
    if re.search(r"preview|exp|experimental|beta", m):
        score -= 25
    if re.search(r"\d{4}-\d{2}-\d{2}|-\d{4}$|-\d{3,}$", m):
        score -= 4
    if re.search(r"gpt-3|gpt-4-|gpt-4$|davinci|1\.0|1\.5-", m):
        score -= 120  # legacy generations
    if re.search(r"reasoner|\br1\b|\bo[134]\b|thinking", m):
        score -= 30  # slow; unnecessary for extraction
    return score


async def list_models(kind: str, api_key: str, base_url: Optional[str], client: Optional[httpx.AsyncClient] = None) -> list[str]:
    """Return chat-capable model ids visible to this API key."""
    own = client is None
    client = client or httpx.AsyncClient(timeout=20.0)
    try:
        if kind == "gemini":
            ids: list[str] = []
            token = None
            for _ in range(5):
                params = {"pageSize": 200}
                if token:
                    params["pageToken"] = token
                res = await client.get(f"{GEMINI_BASE}/models", params=params, headers={"x-goog-api-key": api_key})
                res.raise_for_status()
                data = res.json()
                for item in data.get("models", []):
                    if "generateContent" in (item.get("supportedGenerationMethods") or []):
                        ids.append(str(item["name"]).split("/", 1)[-1])
                token = data.get("nextPageToken")
                if not token:
                    break
        else:
            res = await client.get(
                f"{effective_base_url(kind, base_url)}/models",
                headers={"Authorization": f"Bearer {api_key}"},
            )
            res.raise_for_status()
            payload = res.json()
            rows = payload.get("data", payload) if isinstance(payload, dict) else payload
            ids = [str(r["id"]) for r in rows if isinstance(r, dict) and r.get("id")]
        return sorted({i for i in ids if is_usable_chat_model(i)})
    finally:
        if own:
            await client.aclose()
