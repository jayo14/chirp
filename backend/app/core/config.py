import os
from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, field_validator
from backend.app.core.db_url import normalize_database_url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env", "backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    DEBUG: bool = True
    TIMEZONE: str = "Africa/Lagos"

    # Server
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    BACKEND_SECRET_KEY: str = "chirp-insecure-secret-key-change-in-production"
    ADMIN_API_KEY: str = "chirp-admin-secret-key-change-in-production"
    CORS_ORIGINS: str = "*"
    ENABLE_API_DOCS: bool = False  # /docs and /openapi.json describe every endpoint to whoever asks

    # Gateway
    WHATSAPP_GATEWAY_URL: str = "http://localhost:3000"
    WHATSAPP_GATEWAY_SECRET: str = "chirp-shared-gateway-secret-key-12345"

    # WhatsApp Group & Admin
    CLASS_GROUP_JID: str = "120363028392039203@g.us"
    INITIAL_ADMIN_JIDS: str = "2348000000000@s.whatsapp.net"

    # Database
    DATABASE_URL: str = "sqlite+aiosqlite:///./chirp.db"
    # Optional direct (non-pooled) connection used only by `alembic upgrade`, e.g. Supabase port 5432.
    DATABASE_MIGRATION_URL: Optional[str] = None
    DATABASE_SSL: Optional[bool] = None  # default: on for any non-local Postgres host

    @field_validator("DATABASE_URL", "DATABASE_MIGRATION_URL", mode="before")
    @classmethod
    def _normalize_db_url(cls, value):
        return normalize_database_url(value) if isinstance(value, str) and value.strip() else (None if value == "" else value)

    # Storage
    STORAGE_PROVIDER: str = "local"  # "local", "s3", or "supabase"
    LOCAL_STORAGE_DIR: str = "./uploads"
    S3_ENDPOINT_URL: Optional[str] = None
    S3_REGION: str = "us-east-1"
    S3_BUCKET: Optional[str] = None
    S3_ACCESS_KEY_ID: Optional[str] = None
    S3_SECRET_ACCESS_KEY: Optional[str] = None
    S3_PUBLIC_BASE_URL: Optional[str] = None
    S3_PUBLIC_READ: bool = False  # objects are private by default; the dashboard downloads through the API
    SUPABASE_URL: Optional[str] = None
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = None
    SUPABASE_STORAGE_BUCKET: str = "chirp-attachments"

    # AI
    AI_PROVIDER: str = "mock"  # "deepseek", "gemini", "openai", "openai_compatible", "mock"
    AI_API_KEY: Optional[str] = None
    AI_MODEL: str = "gemini-2.5-flash"
    AI_BASE_URL: Optional[str] = None
    AI_FALLBACK_PROVIDERS: Optional[str] = None

    # OCR (Tesseract). Reliable local OCR text replaces image/PDF tokens sent to the AI.
    OCR_ENABLED: bool = True
    OCR_BINARY: str = "tesseract"
    OCR_LANGUAGES: str = "eng"
    OCR_MIN_CONFIDENCE: float = 70.0
    OCR_MIN_CHARS: int = 40
    PREFER_TEXT_OVER_VISION: bool = True  # skip sending the file to the AI when its text was read locally

    # Onboarding ("Get Chirp for my class")
    TRIAL_DAYS: int = 14
    BOT_PUBLIC_NUMBER: Optional[str] = None  # digits only; defaults to the linked WhatsApp number

    # Reminder & Digests
    DEFAULT_REMINDER_HOURS: int = 24
    # Wait this long after a new assignment before replying, so a burst of messages ("CSC 301 questions", then
    # "submission today") becomes one assignment and one reply instead of one reply per message.
    REPLY_DEBOUNCE_SECONDS: float = 6.0
    FOLLOWUP_MERGE_SECONDS: int = 180
    # Longest one message may wait on the AI (across every provider) before Chirp reads it without AI.
    AI_CALL_BUDGET_SECONDS: float = 45.0
    # Cards still waiting for a yes/no after this many hours are rejected automatically (0 = never).
    PENDING_EXPIRY_HOURS: float = 48.0
    # ChirpAgent draft prices in naira. Flat ₦500 per draft; question, length and rush prices are 0. Change them in the dashboard.
    DRAFT_BASE_PRICE: int = 500
    DRAFT_QUESTION_PRICE: int = 0
    DRAFT_LENGTH_PRICE: int = 0
    DRAFT_RUSH_HOURS: int = 24
    DRAFT_RUSH_PERCENT: int = 0
    # Shown to students who need to add money, e.g. the bank account to transfer to.
    WALLET_FUNDING_INSTRUCTIONS: str = ""
    # Printing prices in naira: a base, then per copy and per page of each copy. All zero means free.
    # Paystack: set both to let students add money themselves with /fund. The key is a secret: keep it in the environment.
    PAYSTACK_SECRET_KEY: Optional[str] = None
    PAYSTACK_PAYER_EMAIL_DOMAIN: str = "chirp.codegallantx.tech"  # Paystack needs an email; students get number@this-domain (use a domain you own)
    FUND_MIN_NAIRA: int = 500
    FUND_MAX_NAIRA: int = 100000
    PRINT_BASE_PRICE: int = 0
    PRINT_COPY_PRICE: int = 0
    PRINT_PAGE_PRICE: int = 0
    # Minimum hours between WhatsApp alerts to admins about the same AI problem.
    AI_ALERT_COOLDOWN_HOURS: float = 3.0
    WEEKLY_DIGEST_DAY: str = "sunday"
    WEEKLY_DIGEST_TIME: str = "17:00"
    SCHEDULER_INTERVAL_SECONDS: int = 60

    @property
    def admin_jid_list(self) -> List[str]:
        if not self.INITIAL_ADMIN_JIDS:
            return []
        return [jid.strip() for jid in self.INITIAL_ADMIN_JIDS.split(",") if jid.strip()]

    @property
    def cors_origin_list(self) -> List[str]:
        if not self.CORS_ORIGINS:
            return ["*"]
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    def validate_production_settings(self) -> None:
        """Fail fast if insecure defaults or placeholder values are used in production."""
        if self.APP_ENV.lower() != "production":
            return

        errors = []
        insecure_defaults = {
            "BACKEND_SECRET_KEY": (self.BACKEND_SECRET_KEY, {
                "chirp-insecure-secret-key-change-in-production",
                "change-me-to-a-super-secret-random-key-in-production",
                "",
            }),
            "ADMIN_API_KEY": (self.ADMIN_API_KEY, {
                "chirp-admin-secret-key-change-in-production",
                "chirp-admin-secret-key-67890",
                "",
            }),
            "WHATSAPP_GATEWAY_SECRET": (self.WHATSAPP_GATEWAY_SECRET, {
                "chirp-shared-gateway-secret-key-12345",
                "",
            }),
            "CLASS_GROUP_JID": (self.CLASS_GROUP_JID, {
                "120363028392039203@g.us",
                "",
            }),
        }

        for name in ("BACKEND_SECRET_KEY", "ADMIN_API_KEY", "WHATSAPP_GATEWAY_SECRET"):
            if len(getattr(self, name) or "") < 24:
                errors.append(f"{name} must be at least 24 characters in production")
        if "*" in self.cors_origin_list:
            errors.append("CORS_ORIGINS must list explicit origins in production, not '*'")
        if self.DEBUG:
            errors.append("DEBUG must be false in production")

        for name, (val, bad_vals) in insecure_defaults.items():
            if not val or val in bad_vals:
                errors.append(f"{name} is missing or still set to an insecure/placeholder value")

        if self.AI_PROVIDER.lower() == "mock":
            errors.append("AI_PROVIDER=mock is not allowed in production")
        if self.AI_PROVIDER.lower() in ("gemini", "openai", "deepseek", "openai_compatible"):
            if not self.AI_API_KEY or "your-ai-api-key" in self.AI_API_KEY.lower():
                errors.append("AI_API_KEY is missing or still set to a placeholder")

        if self.DATABASE_URL.startswith("sqlite"):
            errors.append("DATABASE_URL must point at Postgres in production (SQLite is for local development)")
        if self.STORAGE_PROVIDER.lower() not in ("s3", "supabase"):
            errors.append("STORAGE_PROVIDER must be s3 or supabase in production; local disk does not survive redeploys")

        if self.STORAGE_PROVIDER.lower() == "s3":
            for s3_var in ("S3_ENDPOINT_URL", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"):
                if not getattr(self, s3_var):
                    errors.append(f"{s3_var} is required when STORAGE_PROVIDER=s3")

        if errors:
            raise RuntimeError(
                "Production configuration validation failed: " + "; ".join(errors)
            )


settings = Settings()
