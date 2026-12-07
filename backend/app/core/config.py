from __future__ import annotations

import secrets
from functools import lru_cache
from typing import List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration loaded strictly from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # App & Domain
    APP_ENV: str = "development"
    API_DOMAIN: str = "api.example.com"
    ADMIN_DOMAIN: str = "admin.example.com"
    APP_DEEP_LINK_SCHEME: str = "persiaping://payment/return"
    ALLOWED_CORS_ORIGINS: str = ""
    SHOW_NO_LOGS_CLAIM: bool = True
    SUPPORT_HANDLE: str = "@Echclub_Admin"
    SUPPORT_TELEGRAM_URL: str = "https://t.me/Echclub_Admin"

    # Database & Redis
    DATABASE_URL: str = "postgresql+asyncpg://persiaping:persiaping@localhost:5432/persiaping"
    REDIS_URL: str = "redis://localhost:6379/0"

    # Security & JWT
    JWT_SECRET_KEY: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    JWT_ACCESS_TTL_MINUTES: int = 15
    JWT_REFRESH_TTL_DAYS: int = 30
    HASH_PEPPER: str = Field(default_factory=lambda: secrets.token_urlsafe(32))
    FIELD_ENCRYPTION_KEY: str = ""
    ADMIN_JWT_SECRET_KEY: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    ADMIN_BOOTSTRAP_USERNAME: str = "admin"
    ADMIN_BOOTSTRAP_PASSWORD: str = ""

    # Google Sign-In & Android Play Integrity
    GOOGLE_CLIENT_ID: str = ""
    ANDROID_PACKAGE_NAME: str = "com.persiaping.app"
    PLAY_INTEGRITY_ENFORCE: bool = True
    GOOGLE_PLAY_INTEGRITY_CREDENTIALS_JSON: str = ""

    # SMTP Email OTP
    EMAIL_OTP_ENABLED: bool = False
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = "noreply@example.com"
    SMTP_FROM_NAME: str = "Persia Ping"
    SMTP_USE_TLS: bool = True

    # Upstream Panel (strictly backend-only; never leaked to app)
    PANEL_BASE_URL: str = ""
    PANEL_API_KEY: str = ""
    PANEL_API_KEY_SECONDARY: str = ""
    PANEL_PROBE_USER_GROUP_1: str = "probe_g1_internal"
    PANEL_PROBE_USER_GROUP_6: str = "probe_g6_internal"
    PANEL_PROBE_USER_GROUP_7: str = "probe_g7_internal"
    PANEL_PROBE_REFRESH_SECONDS: int = 600
    PANEL_SUB_CACHE_SECONDS: int = 60

    # Tetra98 Payment Gateway (v1)
    TETRA98_API_KEY: str = ""
    TETRA98_WEBHOOK_SECRET: str = ""
    TETRA98_SANDBOX: bool = False
    TETRA98_BASE_URL: str = "https://api.tetra98.com/api/v1"
    TETRA98_SANDBOX_BASE_URL: str = "https://api.sandbox.tetra98.com/api/v1"

    @field_validator("PANEL_BASE_URL", "TETRA98_BASE_URL", "TETRA98_SANDBOX_BASE_URL")
    @classmethod
    def strip_trailing_slash(cls, v: str) -> str:
        return v.rstrip("/")

    @property
    def cors_origins(self) -> List[str]:
        if not self.ALLOWED_CORS_ORIGINS.strip():
            return []
        return [o.strip() for o in self.ALLOWED_CORS_ORIGINS.split(",") if o.strip()]

    @property
    def active_tetra98_base_url(self) -> str:
        return self.TETRA98_SANDBOX_BASE_URL if self.TETRA98_SANDBOX else self.TETRA98_BASE_URL

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.lower() == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
