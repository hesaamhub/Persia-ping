from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Any, Optional

import aiosmtplib
import httpx
import jwt
from cryptography.fernet import Fernet, InvalidToken
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token

from app.core.config import Settings

logger = logging.getLogger(__name__)


class AuthError(RuntimeError):
    """Raised when token, OTP, Google ID token, or Play Integrity verification fails."""


class FieldEncryptor:
    """Encrypts sensitive DB fields at rest (e.g., panel subscription URLs, TOTP secrets)."""

    def __init__(self, key: str) -> None:
        self._fernet = Fernet(key.encode("utf-8")) if key else None

    def encrypt(self, plaintext: str) -> str:
        if not self._fernet:
            return plaintext
        return self._fernet.encrypt(plaintext.encode("utf-8")).decode("utf-8")

    def decrypt(self, ciphertext: str) -> str:
        if not self._fernet:
            return ciphertext
        try:
            return self._fernet.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
        except InvalidToken as exc:
            raise AuthError("Failed to decrypt protected field") from exc


class PlayIntegrityVerifier:
    """
    Async-safe Play Integrity verifier with cached service-account credentials
    (refreshed off the event loop via asyncio.to_thread) and a shared httpx.AsyncClient.
    """

    def __init__(
        self,
        settings: Settings,
        *,
        http_client: Optional[httpx.AsyncClient] = None,
        credentials: Any = None,
    ) -> None:
        self._settings = settings
        self._owns_client = http_client is None
        self._client = http_client or httpx.AsyncClient(timeout=10.0)
        self._credentials = credentials
        self._cred_lock = asyncio.Lock()

    async def close(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    async def _get_access_token(self) -> str:
        async with self._cred_lock:
            if self._credentials is None:
                if not self._settings.GOOGLE_PLAY_INTEGRITY_CREDENTIALS_JSON:
                    raise AuthError("Play Integrity service account credentials are not configured")
                from google.oauth2 import service_account

                creds_info = json.loads(self._settings.GOOGLE_PLAY_INTEGRITY_CREDENTIALS_JSON)
                self._credentials = service_account.Credentials.from_service_account_info(
                    creds_info,
                    scopes=["https://www.googleapis.com/auth/playintegrity"],
                )

            if not getattr(self._credentials, "valid", False) or not getattr(self._credentials, "token", None):
                from google.auth.transport.requests import Request as GoogleAuthRequest

                await asyncio.to_thread(self._credentials.refresh, GoogleAuthRequest())

            token = getattr(self._credentials, "token", None)
            if not token:
                raise AuthError("Failed to obtain Play Integrity access token")
            return str(token)

    async def decode_token(self, integrity_token: str) -> dict[str, Any]:
        access_token = await self._get_access_token()
        url = f"https://playintegrity.googleapis.com/v1/{self._settings.ANDROID_PACKAGE_NAME}:decodeIntegrityToken"

        last_exc: Optional[Exception] = None
        for attempt in range(2):
            try:
                resp = await self._client.post(
                    url,
                    headers={"Authorization": f"Bearer {access_token}"},
                    json={"integrity_token": integrity_token},
                )
                if resp.status_code >= 500 and attempt == 0:
                    await asyncio.sleep(0.2)
                    continue
                if resp.status_code != 200:
                    raise AuthError("Play Integrity verification failed")
                body = resp.json()
                return body.get("tokenPayloadExternal", {}) if isinstance(body, dict) else {}
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                last_exc = exc
                if attempt == 0:
                    await asyncio.sleep(0.2)
                    continue
                raise AuthError("Play Integrity verification temporarily unavailable") from exc
        raise AuthError("Play Integrity verification failed") from last_exc


def create_access_token(
    *,
    user_id: str,
    device_id: str,
    settings: Settings,
    role: str = "user",
    ttl_minutes: Optional[int] = None,
    session_version: Optional[int] = None,
) -> str:
    now = datetime.now(timezone.utc)
    effective_ttl = ttl_minutes if ttl_minutes is not None else settings.JWT_ACCESS_TTL_MINUTES
    exp = now + timedelta(minutes=max(1, int(effective_ttl)))
    secret = settings.ADMIN_JWT_SECRET_KEY if role == "admin" else settings.JWT_SECRET_KEY
    payload = {
        "sub": user_id,
        "did": device_id,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "iss": settings.API_DOMAIN,
    }
    if session_version is not None:
        # Admin tokens carry the session version current at mint time. Bumping
        # AdminUser.session_version (password reset, 2FA reset/disable) therefore
        # invalidates every previously issued admin token, not just future ones.
        payload["sv"] = int(session_version)
    return jwt.encode(payload, secret, algorithm="HS256")


def decode_access_token(token: str, settings: Settings, expected_role: str = "user") -> dict[str, Any]:
    secret = settings.ADMIN_JWT_SECRET_KEY if expected_role == "admin" else settings.JWT_SECRET_KEY
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            issuer=settings.API_DOMAIN,
            options={"require": ["sub", "exp", "iat", "role"]},
        )
    except jwt.PyJWTError as exc:
        raise AuthError("Invalid or expired access token") from exc

    if payload.get("role") != expected_role:
        raise AuthError("Invalid token role")
    return payload


_CERTS_CACHE_PATH = "/tmp/.google_oauth2_certs.json"
_CERTS_CACHE_TTL_SECONDS = 12 * 60 * 60


class _CachedCertsRequest:
    """
    ``google.auth`` transport that survives a blocked certificate endpoint.

    Some datacentre IP ranges receive ``403 Forbidden`` from
    ``www.googleapis.com/oauth2/v1/certs`` even though the rest of the internet
    works. Google's signing keys rotate slowly, so the last good response is
    cached on disk and reused while the endpoint is unreachable. Everything is
    still signature-verified locally: a stale key set can only fail closed.
    """

    def __init__(self, certs_url: str, inner: Any = None, seed_json: str = "") -> None:
        self._certs_url = certs_url
        self._inner = inner or google_requests.Request()
        # Operator-supplied copy of the key set (GOOGLE_CERTS_JSON). Google's keys
        # rotate slowly, and this is the only way to verify tokens on a cold start
        # when the endpoint is unreachable from inside the container.
        self._seed_json = (seed_json or "").strip()
        self._last_error: Optional[Exception] = None

    def __call__(self, url: str, method: str = "GET", **kwargs: Any) -> Any:
        self._last_error = None
        kwargs.setdefault("timeout", 5)
        try:
            response = self._inner(url, method=method, **kwargs)
        except Exception as exc:  # network/proxy/TLS failure
            response = None
            self._last_error = exc

        if response is not None and getattr(response, "status", 0) == 200:
            try:
                with open(_CERTS_CACHE_PATH, "w", encoding="utf-8") as fh:
                    fh.write(response.data.decode("utf-8"))
            except OSError:
                pass
            return response

        cached = self._read_cache()
        if cached is not None:
            logger.warning(
                "Google certificate endpoint unavailable (%s) — using cached signing keys",
                getattr(response, "status", None) or type(self._last_error).__name__,
            )
            return _SimpleResponse(cached)

        seeded = self._seed_response()
        if seeded is not None:
            logger.warning(
                "Google certificate endpoint unavailable (%s) — using GOOGLE_CERTS_JSON seed",
                getattr(response, "status", None) or type(self._last_error).__name__,
            )
            return seeded

        if response is None:
            raise self._last_error or RuntimeError("certificate request failed")
        return response

    def _seed_response(self) -> Optional[Any]:
        """Serve the operator-provided key set and prime the on-disk cache with it."""
        if not self._seed_json:
            return None
        try:
            parsed = json.loads(self._seed_json)
        except ValueError:
            logger.error("GOOGLE_CERTS_JSON is not valid JSON; ignoring it")
            return None
        if not isinstance(parsed, dict) or not parsed:
            logger.error("GOOGLE_CERTS_JSON must be a non-empty object of kid -> certificate")
            return None
        payload = json.dumps(parsed).encode("utf-8")
        try:
            with open(_CERTS_CACHE_PATH, "wb") as fh:
                fh.write(payload)
        except OSError:
            pass
        return _SimpleResponse(payload)

    @staticmethod
    def _read_cache() -> Optional[bytes]:
        try:
            age = time.time() - os.path.getmtime(_CERTS_CACHE_PATH)
            if age > _CERTS_CACHE_TTL_SECONDS:
                return None
            with open(_CERTS_CACHE_PATH, "rb") as fh:
                return fh.read()
        except OSError:
            return None


class _SimpleResponse:
    """Minimal stand-in for ``google.auth``'s transport response."""

    def __init__(self, data: bytes, status: int = 200) -> None:
        self.data = data
        self.status = status


def verify_google_id_token(raw_id_token: str, settings: Settings) -> dict[str, Any]:
    """
    Server-side Google ID token verification checking iss, aud, exp, and email_verified.
    """
    if not settings.GOOGLE_CLIENT_ID:
        raise AuthError("Google Sign-In is not configured on the server")

    certs_url = (settings.GOOGLE_CERTS_URL or "").strip() or "https://www.googleapis.com/oauth2/v1/certs"

    try:
        info = google_id_token.verify_token(
            raw_id_token,
            _CachedCertsRequest(certs_url, seed_json=getattr(settings, "GOOGLE_CERTS_JSON", "")),
            audience=settings.GOOGLE_CLIENT_ID,
            certs_url=certs_url,
        )
    except Exception as exc:
        # Keep the client-facing message generic (never echo Google's raw error),
        # but leave an actionable trail in the server log: "Wrong recipient",
        # "Token used too late" and "Invalid issuer" need completely different fixes.
        logger.warning(
            "Google ID token rejected: %s: %s (server audience=%s)",
            type(exc).__name__,
            exc,
            settings.GOOGLE_CLIENT_ID,
        )
        raise AuthError("Invalid Google ID token") from exc

    issuer = info.get("iss", "")
    if issuer not in ("accounts.google.com", "https://accounts.google.com"):
        raise AuthError("Untrusted Google token issuer")

    if not info.get("email") or not info.get("email_verified"):
        raise AuthError("Google account email must be verified")

    return {
        "email": str(info["email"]).strip().lower(),
        "sub": str(info["sub"]),
        "email_verified": True,
    }


async def send_otp_email(recipient: str, otp_code: str, settings: Settings) -> None:
    """Send 6-digit login code via SMTP without ever logging the OTP."""
    if not settings.SMTP_HOST:
        if settings.is_production:
            raise AuthError("SMTP is not configured")
        logger.info("SMTP_HOST unset in non-production environment; skipping SMTP dispatch")
        return

    msg = EmailMessage()
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    msg["To"] = recipient
    msg["Subject"] = "کد ورود پرشیا پینگ | Persia Ping Sign-In Code"
    msg.set_content(
        f"کد یک‌بارمصرف ورود شما به پرشیا پینگ: {otp_code}\n"
        f"این کد تا ۱۰ دقیقه معتبر است.\n\n"
        f"Your Persia Ping sign-in code is: {otp_code}\n"
        f"This code expires in 10 minutes. Never share this code."
    )

    await aiosmtplib.send(
        msg,
        hostname=settings.SMTP_HOST,
        port=settings.SMTP_PORT,
        username=settings.SMTP_USERNAME or None,
        password=settings.SMTP_PASSWORD or None,
        start_tls=settings.SMTP_USE_TLS,
        timeout=10,
    )


async def verify_play_integrity(
    *,
    integrity_token: Optional[str],
    expected_nonce: Optional[str],
    settings: Settings,
    enforce: Optional[bool] = None,
    verifier: Optional[PlayIntegrityVerifier] = None,
) -> dict[str, Any]:
    """
    Verify Android Play Integrity verdict via Google Play Integrity API.
    Returns verdict metadata; enforces strict checks when `enforce` (or PLAY_INTEGRITY_ENFORCE) is true.
    """
    is_enforced = settings.PLAY_INTEGRITY_ENFORCE if enforce is None else bool(enforce)
    if not is_enforced:
        return {
            "verified": True,
            "verdict": "SOFT_TOKEN_RECEIVED" if integrity_token else "DEV_BYPASS",
            "basic_only": False,
        }

    if not integrity_token or not expected_nonce:
        raise AuthError("Play Integrity attestation token and nonce are required")

    owned_verifier: Optional[PlayIntegrityVerifier] = None
    active_verifier = verifier
    if active_verifier is None:
        owned_verifier = PlayIntegrityVerifier(settings)
        active_verifier = owned_verifier

    try:
        payload = await active_verifier.decode_token(integrity_token)
    finally:
        if owned_verifier is not None:
            await owned_verifier.close()

    req_details = payload.get("requestDetails", {})
    app_integrity = payload.get("appIntegrity", {})
    device_integrity = payload.get("deviceIntegrity", {})

    if req_details.get("nonce") != expected_nonce:
        raise AuthError("Play Integrity nonce mismatch")
    if req_details.get("requestPackageName") != settings.ANDROID_PACKAGE_NAME:
        raise AuthError("Play Integrity package mismatch")

    app_verdict = app_integrity.get("appRecognitionVerdict", "UNEVALUATED")
    if app_verdict != "PLAY_RECOGNIZED":
        raise AuthError("Unrecognized application build")

    device_verdicts = device_integrity.get("deviceRecognitionVerdict", [])
    meets_device = "MEETS_DEVICE_INTEGRITY" in device_verdicts or "MEETS_STRONG_INTEGRITY" in device_verdicts
    meets_basic = "MEETS_BASIC_INTEGRITY" in device_verdicts

    if not (meets_device or meets_basic):
        raise AuthError("Device failed Play Integrity check")

    return {
        "verified": True,
        "verdict": ",".join(device_verdicts) or "MEETS_BASIC_INTEGRITY",
        "basic_only": (not meets_device) and meets_basic,
    }
