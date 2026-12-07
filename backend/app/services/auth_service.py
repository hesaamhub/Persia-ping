from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Any, Optional

import aiosmtplib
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


def create_access_token(
    *,
    user_id: str,
    device_id: str,
    settings: Settings,
    role: str = "user",
) -> str:
    now = datetime.now(timezone.utc)
    exp = now + timedelta(minutes=settings.JWT_ACCESS_TTL_MINUTES)
    secret = settings.ADMIN_JWT_SECRET_KEY if role == "admin" else settings.JWT_SECRET_KEY
    payload = {
        "sub": user_id,
        "did": device_id,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int(exp.timestamp()),
        "iss": settings.API_DOMAIN,
    }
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


def verify_google_id_token(raw_id_token: str, settings: Settings) -> dict[str, Any]:
    """
    Server-side Google ID token verification checking iss, aud, exp, and email_verified.
    """
    if not settings.GOOGLE_CLIENT_ID:
        raise AuthError("Google Sign-In is not configured on the server")

    try:
        info = google_id_token.verify_oauth2_token(
            raw_id_token,
            google_requests.Request(),
            audience=settings.GOOGLE_CLIENT_ID,
        )
    except Exception as exc:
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
) -> dict[str, Any]:
    """
    Verify Android Play Integrity verdict via Google Play Integrity API.
    Returns verdict metadata; enforces strict checks when PLAY_INTEGRITY_ENFORCE=true.
    """
    if not settings.PLAY_INTEGRITY_ENFORCE:
        return {
            "verified": True,
            "verdict": "SOFT_TOKEN_RECEIVED" if integrity_token else "DEV_BYPASS",
            "basic_only": False,
        }

    if not integrity_token or not expected_nonce:
        raise AuthError("Play Integrity attestation token and nonce are required")

    if not settings.GOOGLE_PLAY_INTEGRITY_CREDENTIALS_JSON:
        raise AuthError("Play Integrity service account credentials are not configured")

    import json
    import httpx
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request

    creds_info = json.loads(settings.GOOGLE_PLAY_INTEGRITY_CREDENTIALS_JSON)
    creds = service_account.Credentials.from_service_account_info(
        creds_info,
        scopes=["https://www.googleapis.com/auth/playintegrity"],
    )
    creds.refresh(Request())

    url = f"https://playintegrity.googleapis.com/v1/{settings.ANDROID_PACKAGE_NAME}:decodeIntegrityToken"
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.post(
            url,
            headers={"Authorization": f"Bearer {creds.token}"},
            json={"integrity_token": integrity_token},
        )
        if resp.status_code != 200:
            raise AuthError("Play Integrity verification failed")
        payload = resp.json().get("tokenPayloadExternal", {})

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
