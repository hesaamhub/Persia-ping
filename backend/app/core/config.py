from __future__ import annotations

import ipaddress
import secrets
from functools import lru_cache
from typing import List, Union

from cryptography.fernet import Fernet
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

IPNetwork = Union[ipaddress.IPv4Network, ipaddress.IPv6Network]

_WEAK_SECRET_MARKERS = (
    "change_me",
    "change-me",
    "changeme",
    "replace_me",
    "replace-me",
    "example",
    "default",
    "dev-secret",
    "test-secret",
    "placeholder",
)
_WEAK_EXACT_VALUES = frozenset(
    {
        "secret",
        "password",
        "admin",
        "admin123",
        "123456",
        "12345678",
        "test",
        "qwerty",
    }
)


def _is_weak_secret(value: str, min_length: int = 32) -> bool:
    stripped = value.strip()
    if len(stripped) < min_length:
        return True
    lowered = stripped.lower()
    if lowered in _WEAK_EXACT_VALUES:
        return True
    return any(marker in lowered for marker in _WEAK_SECRET_MARKERS)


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
    # Optional override for the public base URL handed to the payment gateway.
    # Tetra98 rejects callback/webhook hosts that are not the gateway's own
    # registered website (422 INVALID_CALLBACK), and that host is not always the
    # API host. Empty -> fall back to https://{API_DOMAIN}.
    PAYMENT_BASE_URL: str = ""
    TRUSTED_PROXY_CIDRS: str = "127.0.0.1/32,::1/128"
    # How nginx and the backend are deployed. The default single-host Compose
    # profile uses `network_mode: host` (nginx on the same host, backend bound to
    # 127.0.0.1), where a loopback-only trusted-proxy set is correct. Set
    # "bridge" for Docker bridge networking, where the reverse proxy lives on a
    # separate container/subnet and TRUSTED_PROXY_CIDRS must include that subnet.
    DEPLOYMENT_NETWORK_MODE: str = "host"
    SHOW_NO_LOGS_CLAIM: bool = True
    SUPPORT_HANDLE: str = "@Echclub_Admin"
    SUPPORT_TELEGRAM_URL: str = "https://t.me/Echclub_Admin"

    # Database & Redis
    DATABASE_URL: str = "postgresql+asyncpg://persiaping:persiaping@localhost:5432/persiaping"
    REDIS_URL: str = "redis://localhost:6379/0"
    REQUIRE_REDIS_IN_PRODUCTION: bool = True

    # Security & JWT
    JWT_SECRET_KEY: str = ""
    JWT_ACCESS_TTL_MINUTES: int = 15
    JWT_REFRESH_TTL_DAYS: int = 30
    HASH_PEPPER: str = ""
    FIELD_ENCRYPTION_KEY: str = ""
    ADMIN_JWT_SECRET_KEY: str = ""
    ADMIN_BOOTSTRAP_USERNAME: str = "admin"
    ADMIN_BOOTSTRAP_PASSWORD: str = ""
    ADMIN_2FA_RESET_SECRET: str = ""
    # Break-glass secret for `python -m app.cli reset-admin-password` (host-only).
    # Deliberately separate from the 2FA secret so one leaked value cannot do both.
    ADMIN_PASSWORD_RESET_SECRET: str = ""

    # Google Sign-In & Android Play Integrity
    GOOGLE_CLIENT_ID: str = ""
    # Some datacentre IP ranges get 403 from Google's certificate endpoint. Point
    # this at a reachable mirror/proxy that returns the same JSON key set.
    GOOGLE_CERTS_URL: str = "https://www.googleapis.com/oauth2/v1/certs"
    # Offline copy of that key set (`kid -> x509 cert` JSON) used when the endpoint
    # is unreachable, e.g. when the container's egress is filtered but the host is not.
    GOOGLE_CERTS_JSON: str = ""
    ANDROID_PACKAGE_NAME: str = "com.persiaping.app"
    PLAY_INTEGRITY_ENFORCE: bool = False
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
    PANEL_PROVIDER: str = "pasarguard"  # pasarguard | guard
    PANEL_BASE_URL: str = ""
    PANEL_API_KEY: str = ""
    # Guard subscriptions are assigned by resolving these names via /api/services.
    # Numeric IDs remain fallback-compatible with older deployments if names are blank.
    GUARD_TRIAL_SERVICE_NAME: str = "All Tunnel"
    GUARD_PAID_SERVICE_NAME: str = "All"
    GUARD_TRIAL_SERVICE_ID: int = 4
    GUARD_PAID_SERVICE_ID: int = 1
    # Explicit Guard service -> Persia Ping group attribution ("9:7,12:6").
    # Unlisted services fall back to the base group only when Persia Ping itself
    # assigns them; anything else is dropped as UNMAPPED_GROUP.
    GUARD_SERVICE_GROUPS: str = ""
    PANEL_API_KEY_SECONDARY: str = ""
    # OAuth2 credentials for panels exposing POST /api/admin/token. When set,
    # bearer authentication is preferred over the legacy X-Api-Key mechanism.
    PANEL_ADMIN_USERNAME: str = ""
    PANEL_ADMIN_PASSWORD: str = ""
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

    @model_validator(mode="after")
    def populate_dev_ephemeral_secrets(self) -> "Settings":
        # Only non-production environments may synthesize ephemeral runtime secrets.
        # Production strictly enforces explicit secrets via validate_startup_secrets().
        if not self.is_production:
            if not self.JWT_SECRET_KEY.strip():
                self.JWT_SECRET_KEY = secrets.token_urlsafe(48)
            if not self.ADMIN_JWT_SECRET_KEY.strip():
                self.ADMIN_JWT_SECRET_KEY = secrets.token_urlsafe(48)
            if not self.HASH_PEPPER.strip():
                self.HASH_PEPPER = secrets.token_urlsafe(32)
        return self

    def validate_startup_secrets(self) -> None:
        """Fail fast at startup in production when critical secrets or proxy trust are misconfigured."""
        if not self.is_production:
            return

        errors: list[str] = []

        if self.PANEL_PROVIDER.strip().lower() not in {"pasarguard", "guard"}:
            errors.append("PANEL_PROVIDER must be either 'pasarguard' or 'guard'")
        if self.PANEL_PROVIDER.strip().lower() == "guard":
            if not self.PANEL_BASE_URL.strip() or not self.PANEL_API_KEY.strip():
                errors.append("PANEL_BASE_URL and PANEL_API_KEY are required when PANEL_PROVIDER=guard")
            if self.GUARD_TRIAL_SERVICE_ID <= 0 or self.GUARD_PAID_SERVICE_ID <= 0:
                errors.append("Guard service IDs must be positive when PANEL_PROVIDER=guard")

        if _is_weak_secret(self.JWT_SECRET_KEY, min_length=32):
            errors.append("JWT_SECRET_KEY must be set to a strong non-placeholder secret (>= 32 chars)")
        if _is_weak_secret(self.ADMIN_JWT_SECRET_KEY, min_length=32):
            errors.append("ADMIN_JWT_SECRET_KEY must be set to a strong non-placeholder secret (>= 32 chars)")
        if (
            self.JWT_SECRET_KEY.strip()
            and self.ADMIN_JWT_SECRET_KEY.strip()
            and self.JWT_SECRET_KEY.strip() == self.ADMIN_JWT_SECRET_KEY.strip()
        ):
            errors.append("ADMIN_JWT_SECRET_KEY must be distinct from JWT_SECRET_KEY")
        if _is_weak_secret(self.HASH_PEPPER, min_length=32):
            errors.append("HASH_PEPPER must be set to a strong non-placeholder secret (>= 32 chars)")

        fernet_key = self.FIELD_ENCRYPTION_KEY.strip()
        if not fernet_key or _is_weak_secret(fernet_key, min_length=32):
            errors.append("FIELD_ENCRYPTION_KEY must be set to a valid Fernet key in production")
        else:
            try:
                Fernet(fernet_key.encode("utf-8"))
            except Exception:
                errors.append("FIELD_ENCRYPTION_KEY is not a valid base64 Fernet key")

        if self.TETRA98_API_KEY.strip() and _is_weak_secret(self.TETRA98_WEBHOOK_SECRET, min_length=24):
            errors.append("TETRA98_WEBHOOK_SECRET must be set to a strong secret (>= 24 chars) when TETRA98_API_KEY is configured")

        bootstrap_pw = self.ADMIN_BOOTSTRAP_PASSWORD.strip()
        if bootstrap_pw and _is_weak_secret(bootstrap_pw, min_length=12):
            errors.append("ADMIN_BOOTSTRAP_PASSWORD must be >= 12 chars and not a placeholder/weak password")

        if self.has_only_loopback_trusted_proxies and not self.use_host_network_deployment:
            errors.append(
                "TRUSTED_PROXY_CIDRS only contains loopback addresses; behind nginx/Docker every user would "
                "share one peer IP and exhaust IP rate limits globally. Add your reverse proxy subnet "
                "(e.g. 127.0.0.1/32,::1/128,172.30.0.0/24). Set DEPLOYMENT_NETWORK_MODE=host for the default "
                "single-host deployment, where loopback proxies are correct."
            )

        if errors:
            raise RuntimeError("Invalid production startup secrets: " + "; ".join(errors))

    @property
    def cors_origins(self) -> List[str]:
        if not self.ALLOWED_CORS_ORIGINS.strip():
            return []
        return [o.strip() for o in self.ALLOWED_CORS_ORIGINS.split(",") if o.strip()]

    @property
    def trusted_proxy_networks(self) -> List[IPNetwork]:
        networks: List[IPNetwork] = []
        for raw in self.TRUSTED_PROXY_CIDRS.split(","):
            item = raw.strip()
            if not item:
                continue
            try:
                networks.append(ipaddress.ip_network(item, strict=False))
            except ValueError:
                continue
        return networks

    @property
    def use_host_network_deployment(self) -> bool:
        return (self.DEPLOYMENT_NETWORK_MODE or "host").strip().lower() in {
            "host",
            "host-network",
            "host_network",
            "single-host",
            "single_host",
        }

    @property
    def has_only_loopback_trusted_proxies(self) -> bool:
        nets = self.trusted_proxy_networks
        if not nets:
            return True
        return all(net.is_loopback for net in nets)

    @property
    def payment_public_base_url(self) -> str:
        configured = self.PAYMENT_BASE_URL.strip().rstrip("/")
        return configured or f"https://{self.API_DOMAIN}"

    @property
    def active_tetra98_base_url(self) -> str:
        return self.TETRA98_SANDBOX_BASE_URL if self.TETRA98_SANDBOX else self.TETRA98_BASE_URL

    @property
    def is_production(self) -> bool:
        return self.APP_ENV.lower() == "production"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
