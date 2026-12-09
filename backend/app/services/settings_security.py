import re

SENSITIVE_SETTING_PARTS = (
    "key",
    "secret",
    "token",
    "password",
    "credential",
    "auth",
    "private",
    "signing",
    "cookie",
    "jwt",
    "webhook",
)


def is_sensitive_setting(key: str) -> bool:
    normalized = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", key).casefold()
    tokens = set(re.findall(r"[a-z0-9]+", normalized))
    compact = re.sub(r"[^a-z0-9]", "", normalized)
    compounds = {"apikey", "accesstoken", "refreshtoken", "privatekey", "webhooksecret"}
    return bool(tokens.intersection(SENSITIVE_SETTING_PARTS) or compounds.intersection({compact}))


def safe_setting(setting) -> dict:
    sensitive = is_sensitive_setting(setting.key)
    return {
        "key": setting.key,
        "value": None if sensitive else setting.value,
        "is_secret": sensitive,
        "configured": bool(setting.value) if sensitive else True,
        "description": setting.description,
        "updated_at": setting.updated_at.isoformat() if setting.updated_at else None,
    }
