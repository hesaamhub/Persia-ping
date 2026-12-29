from __future__ import annotations

import asyncio
import json
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    AuthContext,
    get_client_ip,
    get_current_admin,
    get_current_auth,
    get_integrity_verifier,
    get_panel_client,
    get_payment_provider,
    get_rate_limiter,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import RateLimitExceeded, RateLimiter
from app.core.security_primitives import (
    compute_risk_score,
    generate_order_code,
    generate_otp_code,
    generate_refresh_token,
    hash_identifier,
    hash_otp_code,
    hash_token,
    is_disposable_email,
    normalize_email,
    verify_otp_code,
)
from app.db.session import get_db
from app.models import (
    AdminUser,
    AppSetting,
    AuditLog,
    CategoryRule,
    Device,
    EmailCode,
    Order,
    PanelAccount,
    Plan,
    PromoCode,
    PromoRedemption,
    RefreshToken,
    Subscription,
    TrialClaim,
    User,
    new_uuid,
)
from app.schemas.api import (
    AppConfigResponse,
    AttestNonceResponse,
    AuthTokenResponse,
    AuthUserSummary,
    BindDeviceResponse,
    CreateOrderRequest,
    DeviceResponse,
    EmailOtpRequest,
    EmailOtpVerifyRequest,
    GoogleAuthRequest,
    LogoutRequest,
    MeResponse,
    OrderResponse,
    PlanResponse,
    RefreshTokenRequest,
    TrialClaimRequest,
)
from app.services.auth_service import (
    AuthError,
    FieldEncryptor,
    PlayIntegrityVerifier,
    create_access_token,
    send_otp_email,
    verify_google_id_token,
    verify_play_integrity,
)
from app.services.normalizer import (
    resolve_group_id,
    CategoryRuleSpec,
    RawProbeServer,
    compute_catalog_etag,
    extract_proxy_entries,
    normalize_server_catalog,
)
from app.services.panel_client import PanelClient, PanelClientError
from app.services.panel_sync import PANEL_BACKOFF_BASE_SECONDS, resolve_provisioning_status
from app.services.payment_provider import PaymentProvider, PaymentProviderError
from app.services.provisioning import (
    ProvisioningError,
    bind_device_slot,
    claim_free_trial,
    count_active_user_devices,
    ensure_device_capacity_for_login,
    delete_user_account,
    fulfill_paid_order_idempotently,
    get_trial_settings,
    remove_device_slot,
    resolve_account_device_limit,
    transition_trial_to_free_allowance,
)
from app.services.security_policy import get_security_policy

# Google ID-token verification performs blocking network I/O (certificate fetch)
# and CPU-bound signature verification. It must never run on the event loop.
_GOOGLE_VERIFY_TIMEOUT_SECONDS = 10.0
from app.services.tetra98_crypto import (
    validate_tetra98_settlement,
    verify_tetra98_webhook_signature,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1", tags=["v1"])


def _handle_rate_limit(exc: RateLimitExceeded) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail="Too many requests. Please try again later.",
        headers={"Retry-After": str(exc.retry_after_seconds)},
    )


async def _is_email_otp_enabled(db: AsyncSession, settings: Settings) -> bool:
    remote_row = await db.get(AppSetting, "remote_config")
    remote = remote_row.value_json if remote_row and isinstance(remote_row.value_json, dict) else {}
    return bool(remote.get("email_otp_enabled", settings.EMAIL_OTP_ENABLED))


def _serialize_order(order: Order) -> OrderResponse:
    return OrderResponse(
        id=order.id,
        order_code=order.order_code,
        plan_id=order.plan_id,
        amount_toman=order.amount_toman,
        amount_rial=order.amount_rial,
        discount_toman=order.discount_toman,
        bonus_days=order.bonus_days,
        currency=order.currency,
        status=order.status,
        payment_url=order.payment_url,
        expires_at=order.expires_at,
        paid_at=order.paid_at,
    )


async def _resolve_or_create_user(
    *,
    db: AsyncSession,
    email: str,
    google_sub: Optional[str] = None,
) -> User:
    """Resolve-or-create an account for an identity, safe against concurrent first sign-ins.

    Two requests from the same brand-new user interleave as
    ``SELECT (nothing) -> INSERT`` twice: the loser used to hit the ``users.email`` /
    ``users.google_sub`` unique index and bubble up a 500. The insert therefore runs in
    its own SAVEPOINT — a failed insert must NOT roll back the outer transaction, which
    still holds the consumed OTP row — and the winner's row is re-read afterwards.
    ``db.rollback()`` is deliberately never called here: it would discard that OTP
    consumption and let the losing request issue a second session for a dead code.
    """
    if google_sub:
        by_subject = await db.scalar(select(User).where(User.google_sub == google_sub))
        if by_subject is not None:
            return by_subject
    existing = await db.scalar(select(User).where(User.email == email))
    if existing is not None:
        return existing

    fresh = User(email=email, email_verified=True, google_sub=google_sub, status="active")
    try:
        async with db.begin_nested():
            db.add(fresh)
            await db.flush()
    except IntegrityError:
        # Another request won the race. Re-read: under READ COMMITTED the winner's row is
        # visible to this transaction now that its insert has conflicted with ours.
        # The outer transaction is intentionally NOT rolled back — it still holds the
        # consumed OTP row that must survive.
        winner = await db.scalar(select(User).where(User.email == email))
        if winner is None and google_sub:
            winner = await db.scalar(select(User).where(User.google_sub == google_sub))
        if winner is None:
            # Should only happen under REPEATABLE READ (snapshot too old) or if the other
            # transaction rolled back. Ask the client to retry instead of guessing.
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "SESSION_RACE_IN_PROGRESS",
                    "message": "Another sign-in for this account is still finishing. Please retry.",
                },
            )
        return winner
    return fresh


async def _upsert_device_and_issue_tokens(
    *,
    db: AsyncSession,
    user: User,
    raw_device_id: str,
    device_label: str,
    integrity_result: dict[str, Any],
    risk_signals: dict[str, Any],
    settings: Settings,
) -> AuthTokenResponse:
    now = datetime.now(timezone.utc)
    device_hash = hash_identifier(raw_device_id, settings.HASH_PEPPER)

    merged_signals = dict(risk_signals)
    if integrity_result.get("basic_only"):
        merged_signals["play_integrity_basic_only"] = True
    risk_score = compute_risk_score(merged_signals)
    user.risk_score = max(user.risk_score, risk_score)

    device = await db.scalar(
        select(Device).where(Device.user_id == user.id, Device.device_id_hash == device_hash)
    )
    if device is None or device.is_revoked:
        # Frees slots held by devices that have been idle for a day (reinstall/phone
        # change) and only rejects when every slot is genuinely in active use.
        try:
            await ensure_device_capacity_for_login(db=db, user=user, now=now)
        except ProvisioningError as exc:
            limit, _ = await resolve_account_device_limit(db, user.id, now=now)
            raise HTTPException(
                status_code=exc.status_code,
                detail={
                    "code": exc.code,
                    "message": str(exc),
                    "limit": limit,
                    "active_devices": await count_active_user_devices(db, user.id),
                },
            ) from exc

    if device is None:
        candidate = Device(
            user_id=user.id,
            device_id_hash=device_hash,
            device_label=device_label.strip()[:100] or "Android Device",
            platform="android",
            last_integrity_verdict=integrity_result.get("verdict"),
            risk_signals=merged_signals,
            is_revoked=False,
            last_seen_at=now,
        )
        try:
            async with db.begin_nested():
                db.add(candidate)
                await db.flush()
            device = candidate
        except IntegrityError:
            # Same device signed in twice concurrently: reuse the winning row rather
            # than 500-ing on devices.user_id/device_id_hash, and never hand out a
            # second slot for it.
            device = await db.scalar(
                select(Device).where(Device.user_id == user.id, Device.device_id_hash == device_hash)
            )
            if device is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail={
                        "code": "SESSION_RACE_IN_PROGRESS",
                        "message": "Another sign-in on this device is still finishing. Please retry.",
                    },
                )
            device.is_revoked = False
            device.last_seen_at = now
            device.device_label = device_label.strip()[:100] or device.device_label
            device.last_integrity_verdict = integrity_result.get("verdict")
            device.risk_signals = merged_signals
    else:
        device.device_label = device_label.strip()[:100] or device.device_label
        device.last_integrity_verdict = integrity_result.get("verdict")
        device.risk_signals = merged_signals
        device.is_revoked = False
        device.last_seen_at = now

    raw_refresh = generate_refresh_token()
    family_id = new_uuid()
    db.add(
        RefreshToken(
            user_id=user.id,
            device_id=device.id,
            family_id=family_id,
            token_hash=hash_token(raw_refresh),
            expires_at=now + timedelta(days=settings.JWT_REFRESH_TTL_DAYS),
        )
    )
    await db.commit()

    access_token = create_access_token(user_id=user.id, device_id=device.id, settings=settings, role="user")
    return AuthTokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in_seconds=settings.JWT_ACCESS_TTL_MINUTES * 60,
        user=AuthUserSummary(id=user.id, email=user.email, display_name=None),
    )


async def _check_attestation(
    *,
    limiter: RateLimiter,
    integrity_token: Optional[str],
    integrity_nonce: Optional[str],
    settings: Settings,
    enforce: Optional[bool] = None,
    verifier: Optional[PlayIntegrityVerifier] = None,
) -> dict[str, Any]:
    is_enforced = settings.PLAY_INTEGRITY_ENFORCE if enforce is None else bool(enforce)
    if is_enforced:
        if not integrity_nonce or not await limiter.consume_nonce(integrity_nonce):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid or expired attestation nonce")
    try:
        return await verify_play_integrity(
            integrity_token=integrity_token,
            expected_nonce=integrity_nonce,
            settings=settings,
            enforce=is_enforced,
            verifier=verifier,
        )
    except AuthError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))


# -------------------- Public Remote App Config --------------------

@router.get("/config", response_model=AppConfigResponse)
async def get_app_config(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> AppConfigResponse:
    """Public remote feature flags consumed by the Android app at startup (before auth)."""
    ip = get_client_ip(request)
    try:
        await limiter.hit(f"app_config:{ip}", limit=60, window_seconds=60)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    remote_row = await db.get(AppSetting, "remote_config")
    remote = remote_row.value_json if remote_row and isinstance(remote_row.value_json, dict) else {}

    trial_cfg = await get_trial_settings(db, settings)

    support_row = await db.get(AppSetting, "support")
    support_url = (
        str(support_row.value_json.get("support_telegram_url"))
        if support_row
        and isinstance(support_row.value_json, dict)
        and support_row.value_json.get("support_telegram_url")
        else settings.SUPPORT_TELEGRAM_URL
    )

    sec_row = await db.get(AppSetting, "security_policy")
    sec_cfg = sec_row.value_json if sec_row and isinstance(sec_row.value_json, dict) else {}

    email_otp_enabled = bool(remote.get("email_otp_enabled", settings.EMAIL_OTP_ENABLED))
    play_integrity_enforce = bool(sec_cfg.get("play_integrity_enforce", settings.PLAY_INTEGRITY_ENFORCE))

    response.headers["Cache-Control"] = "public, max-age=60"
    return AppConfigResponse(
        email_otp_enabled=email_otp_enabled,
        play_integrity_enforce=play_integrity_enforce,
        show_no_logs_claim=bool(trial_cfg.get("show_no_logs_claim", settings.SHOW_NO_LOGS_CLAIM)),
        min_supported_version=str(remote.get("min_supported_version", "1.0.0")),
        latest_version=str(remote.get("latest_version", "1.0.0")),
        force_update=bool(remote.get("force_update", False)),
        maintenance_mode=bool(remote.get("maintenance_mode", False)),
        maintenance_message=str(remote.get("maintenance_message", "")),
        broadcast_banner_enabled=bool(remote.get("broadcast_banner_enabled", False)),
        broadcast_banner_fa=str(remote.get("broadcast_banner_fa", "")),
        broadcast_banner_en=str(remote.get("broadcast_banner_en", "")),
        support_handle=settings.SUPPORT_HANDLE,
        support_telegram_url=support_url,
    )


# -------------------- Attestation --------------------

@router.post("/attest/nonce", response_model=AttestNonceResponse)
async def create_attest_nonce(
    request: Request,
    limiter: RateLimiter = Depends(get_rate_limiter),
) -> AttestNonceResponse:
    ip = get_client_ip(request)
    try:
        await limiter.hit(f"attest_nonce:{ip}", limit=20, window_seconds=60)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    nonce = secrets.token_urlsafe(32)
    await limiter.set_nonce(nonce, ttl_seconds=300)
    return AttestNonceResponse(nonce=nonce, expires_in_seconds=300)


# -------------------- Authentication --------------------

@router.post("/auth/google", response_model=AuthTokenResponse)
async def auth_google(
    body: GoogleAuthRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    verifier: Optional[PlayIntegrityVerifier] = Depends(get_integrity_verifier),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    sec_policy = await get_security_policy(db, settings)
    login_limit = max(3, int(sec_policy.get("rate_limit_login_per_5m", 10)))

    ip = get_client_ip(request)
    ip_hash = hash_identifier(ip, settings.HASH_PEPPER)
    device_hash = hash_identifier(body.device_id, settings.HASH_PEPPER)
    try:
        # Composite IP+device key avoids penalizing innocent mobile users behind carrier CGNAT
        await limiter.hit(f"auth_google:{ip_hash}:{device_hash}", limit=login_limit, window_seconds=300)
        await limiter.hit(f"auth_google_ip:{ip_hash}", limit=max(60, login_limit * 6), window_seconds=300)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    integrity = await _check_attestation(
        limiter=limiter,
        integrity_token=body.integrity_token,
        integrity_nonce=body.integrity_nonce,
        settings=settings,
        enforce=bool(sec_policy.get("play_integrity_enforce", settings.PLAY_INTEGRITY_ENFORCE)),
        verifier=verifier,
    )

    try:
        g_info = await asyncio.wait_for(
            asyncio.to_thread(verify_google_id_token, body.id_token, settings),
            timeout=_GOOGLE_VERIFY_TIMEOUT_SECONDS,
        )
    except AuthError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc))
    except asyncio.TimeoutError as exc:
        logger.warning("Google ID token verification timed out for a login attempt")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google Sign-In verification timed out") from exc

    email = g_info["email"]
    if bool(sec_policy.get("block_disposable_emails", True)) and is_disposable_email(email):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email domain is not allowed")

    google_sub = g_info["sub"]
    # Google subject is the stable identity key. Resolve it before email so an
    # existing account can still sign in if its verified Google email changed;
    # otherwise a second user insert can violate users.google_sub's unique index.
    user = await db.scalar(select(User).where(User.google_sub == google_sub))
    email_user = await db.scalar(select(User).where(User.email == email))

    if user is not None:
        if user.status != "active":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is blocked")
        if email_user is not None and email_user.id != user.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "GOOGLE_ACCOUNT_CONFLICT",
                    "message": "This Google account conflicts with an existing email account. Contact support.",
                },
            )
        # Google has already verified this address. Keep the unique email index
        # safe by refusing to overwrite a different account (checked above).
        user.email = email
        user.email_verified = True
    elif email_user is None:
        user = await _resolve_or_create_user(db=db, email=email, google_sub=google_sub)
        user.email_verified = True
        if user.status != "active":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is blocked")
    else:
        user = email_user
        if user.status != "active":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is blocked")
        if not user.google_sub:
            user.google_sub = google_sub
        user.email_verified = True

    return await _upsert_device_and_issue_tokens(
        db=db,
        user=user,
        raw_device_id=body.device_id,
        device_label=body.device_label,
        integrity_result=integrity,
        risk_signals=body.risk_signals.model_dump(),
        settings=settings,
    )


@router.post("/auth/email/request", status_code=status.HTTP_202_ACCEPTED)
async def auth_email_request(
    body: EmailOtpRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    if not await _is_email_otp_enabled(db, settings):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_OTP_DISABLED",
                "message": "Email OTP sign-in is currently disabled. Please sign in with Google.",
            },
        )

    sec_policy = await get_security_policy(db, settings)
    email = normalize_email(str(body.email))
    if bool(sec_policy.get("block_disposable_emails", True)) and is_disposable_email(email):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Disposable email addresses are not allowed")

    ip = get_client_ip(request)
    ip_hash = hash_identifier(ip, settings.HASH_PEPPER)
    email_hash = hash_identifier(email, settings.HASH_PEPPER)
    device_hash = hash_identifier(body.device_id, settings.HASH_PEPPER)

    try:
        # Enforce resend cooldown (1 / 60s per email) + composite IP+email / per-device limits (CGNAT-safe)
        await limiter.hit(f"otp_cd:{email_hash}", limit=1, window_seconds=60)
        # Keep a per-IP ceiling independent of user/device identifiers, which an
        # attacker can rotate to otherwise bypass the more granular quotas.
        await limiter.hit(f"otp_ip:{ip_hash}", limit=20, window_seconds=3600)
        await limiter.hit(f"otp_email:{email_hash}", limit=5, window_seconds=3600)
        await limiter.hit(f"otp_ip_dev:{ip_hash}:{device_hash}", limit=10, window_seconds=3600)
        await limiter.hit(f"otp_dev:{device_hash}", limit=8, window_seconds=3600)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    code = generate_otp_code()
    now = datetime.now(timezone.utc)
    db.add(
        EmailCode(
            # Only the keyed hash is stored: the row is enough to verify a code and to
            # purge it with the account, without the table becoming a permanent address log.
            email=None,
            email_hash=email_hash,
            code_hash=hash_otp_code(email, code, settings.HASH_PEPPER),
            device_id_hash=device_hash,
            ip_hash=ip_hash,
            attempts=0,
            expires_at=now + timedelta(minutes=10),
        )
    )
    await db.commit()

    await send_otp_email(email, code, settings)
    return {"sent": True, "expires_in_seconds": 600, "resend_cooldown_seconds": 60}


@router.post("/auth/email/verify", response_model=AuthTokenResponse)
async def auth_email_verify(
    body: EmailOtpVerifyRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    verifier: Optional[PlayIntegrityVerifier] = Depends(get_integrity_verifier),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    if not await _is_email_otp_enabled(db, settings):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "EMAIL_OTP_DISABLED",
                "message": "Email OTP sign-in is currently disabled. Please sign in with Google.",
            },
        )

    sec_policy = await get_security_policy(db, settings)
    login_limit = max(3, int(sec_policy.get("rate_limit_login_per_5m", 10)))

    email = normalize_email(str(body.email))
    ip = get_client_ip(request)
    ip_hash = hash_identifier(ip, settings.HASH_PEPPER)
    email_hash = hash_identifier(email, settings.HASH_PEPPER)
    try:
        await limiter.hit(f"otp_verify:{ip_hash}:{email_hash}", limit=login_limit, window_seconds=300)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    integrity = await _check_attestation(
        limiter=limiter,
        integrity_token=body.integrity_token,
        integrity_nonce=body.integrity_nonce,
        settings=settings,
        enforce=bool(sec_policy.get("play_integrity_enforce", settings.PLAY_INTEGRITY_ENFORCE)),
        verifier=verifier,
    )

    now = datetime.now(timezone.utc)
    record = await db.scalar(
        select(EmailCode)
        .where(EmailCode.email_hash == email_hash, EmailCode.consumed_at.is_(None))
        .order_by(EmailCode.created_at.desc())
    )
    if not record or record.expires_at <= now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Code expired or invalid")

    if record.attempts >= 5:
        record.consumed_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Maximum verification attempts exceeded")

    if not verify_otp_code(email, body.code, record.code_hash, settings.HASH_PEPPER):
        record.attempts += 1
        if record.attempts >= 5:
            record.consumed_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification code")

    # Single use, enforced by the database rather than by read-then-write: two requests
    # carrying the same valid code must not both reach the session-issuing branch.
    claim = await db.execute(
        update(EmailCode)
        .where(EmailCode.id == record.id, EmailCode.consumed_at.is_(None))
        .values(consumed_at=now)
    )
    if int(claim.rowcount or 0) != 1:
        await db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Code expired or invalid")
    record.consumed_at = now

    user = await _resolve_or_create_user(db=db, email=email)
    if user.status != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is blocked")
    user.email_verified = True

    return await _upsert_device_and_issue_tokens(
        db=db,
        user=user,
        raw_device_id=body.device_id,
        device_label=body.device_label,
        integrity_result=integrity,
        risk_signals=body.risk_signals.model_dump(),
        settings=settings,
    )


@router.post("/auth/refresh", response_model=AuthTokenResponse)
async def auth_refresh(
    body: RefreshTokenRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> AuthTokenResponse:
    ip = get_client_ip(request)
    try:
        await limiter.hit(f"auth_refresh:{ip}", limit=30, window_seconds=300)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    now = datetime.now(timezone.utc)
    token_hash = hash_token(body.refresh_token)
    stored = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    if not stored:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    # Reuse detection: if already rotated or revoked, revoke the ENTIRE token family immediately!
    if stored.rotated_at is not None or stored.revoked_at is not None:
        family_tokens = (
            await db.scalars(
                select(RefreshToken).where(
                    RefreshToken.family_id == stored.family_id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        ).all()
        for tok in family_tokens:
            tok.revoked_at = now
        db.add(
            AuditLog(
                actor_type="system",
                actor_id="auth_guard",
                action="auth.refresh_reuse_detected",
                target_type="user",
                target_id=stored.user_id,
                metadata_json={"family_id": stored.family_id},
            )
        )
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session revoked due to token reuse")

    if stored.expires_at <= now:
        stored.revoked_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    # Verify strict device_id binding
    device = await db.get(Device, stored.device_id)
    expected_device_hash = hash_identifier(body.device_id, settings.HASH_PEPPER)
    if not device or device.is_revoked or device.device_id_hash != expected_device_hash:
        stored.revoked_at = now
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Device binding mismatch")

    user = await db.get(User, stored.user_id)
    if not user or user.status != "active":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account inactive")

    # Rotate token inside same family
    stored.rotated_at = now
    new_raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            device_id=device.id,
            family_id=stored.family_id,
            token_hash=hash_token(new_raw_refresh),
            expires_at=now + timedelta(days=settings.JWT_REFRESH_TTL_DAYS),
        )
    )
    device.last_seen_at = now
    await db.commit()

    access_token = create_access_token(user_id=user.id, device_id=device.id, settings=settings, role="user")
    return AuthTokenResponse(
        access_token=access_token,
        refresh_token=new_raw_refresh,
        expires_in_seconds=settings.JWT_ACCESS_TTL_MINUTES * 60,
        user=AuthUserSummary(id=user.id, email=user.email, display_name=None),
    )


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT, response_model=None)
async def auth_logout(
    body: LogoutRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> Response:
    now = datetime.now(timezone.utc)
    if body.refresh_token:
        tok = await db.scalar(
            select(RefreshToken).where(
                RefreshToken.token_hash == hash_token(body.refresh_token),
                RefreshToken.user_id == auth.user.id,
            )
        )
        if tok:
            family_tokens = (
                await db.scalars(select(RefreshToken).where(RefreshToken.family_id == tok.family_id))
            ).all()
            for item in family_tokens:
                item.revoked_at = now
    else:
        device_tokens = (
            await db.scalars(
                select(RefreshToken).where(
                    RefreshToken.user_id == auth.user.id,
                    RefreshToken.device_id == auth.device.id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        ).all()
        for item in device_tokens:
            item.revoked_at = now
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# -------------------- Account & Devices --------------------

@router.get("/me", response_model=MeResponse)
async def get_me(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> MeResponse:
    now = datetime.now(timezone.utc)
    trial_cfg = await get_trial_settings(db, settings)
    sub = await db.scalar(
        select(Subscription)
        .where(Subscription.user_id == auth.user.id, Subscription.status == "active")
        .order_by(Subscription.expires_at.desc())
    )

    # If a Phase-1 trial passed expires_at before the background sweeper ran,
    # move active non-blocked users seamlessly onto the Phase-2 free allowance.
    if sub and sub.kind == "trial" and sub.expires_at <= now and auth.user.status == "active":
        await transition_trial_to_free_allowance(
            db=db,
            sub=sub,
            user=auth.user,
            panel_client=panel_client,
            settings=settings,
            now=now,
        )
        await db.commit()
        await db.refresh(sub)

    sub_payload: Optional[dict[str, Any]] = None
    if sub and sub.expires_at > now:
        days_left = max(0, int((sub.expires_at - now).total_seconds() // 86400))
        used_traffic_bytes = 0
        # Best-effort live traffic usage for trial/free accounts (without exposing panel username or URL)
        if sub.kind in ("trial", "free"):
            acc = await db.scalar(
                select(PanelAccount).where(
                    PanelAccount.user_id == auth.user.id,
                    PanelAccount.status == "active",
                )
            )
            if acc:
                try:
                    info = await panel_client.get_user(acc.panel_username)
                    if info:
                        used_traffic_bytes = int(info.get("used_traffic", 0) or 0)
                except Exception:
                    pass

        plan = await db.get(Plan, sub.plan_id) if sub.plan_id else None
        if sub.kind == "free":
            plan_name_fa = "سهمیه رایگان روزانه"
            plan_name_en = "Free Daily Allowance"
            trial_phase: Optional[str] = "post_trial"
            daily_limit_mb: Optional[int] = int(trial_cfg["post_trial_daily_mb"])
        elif sub.kind == "trial":
            plan_name_fa = "آزمایشی رایگان"
            plan_name_en = "Free Trial"
            trial_phase = "trial"
            daily_limit_mb = int(trial_cfg["trial_daily_mb"])
        else:
            plan_name_fa = plan.name_fa if plan else "اشتراک ویژه"
            plan_name_en = plan.name_en if plan else "Pro Subscription"
            trial_phase = None
            daily_limit_mb = None

        sub_payload = {
            "kind": sub.kind,
            "status": sub.status,
            "trial_phase": trial_phase,
            "plan_name_fa": plan_name_fa,
            "plan_name_en": plan_name_en,
            "days_left": days_left,
            "expires_at": sub.expires_at.isoformat(),
            "is_unlimited": sub.data_limit_bytes is None,
            "data_limit_bytes": sub.data_limit_bytes,
            "traffic_resets_daily": sub.kind in ("trial", "free"),
            "daily_limit_mb": daily_limit_mb,
            "trial_days": int(trial_cfg["trial_days"]) if sub.kind in ("trial", "free") else None,
            "trial_daily_mb": int(trial_cfg["trial_daily_mb"]) if sub.kind in ("trial", "free") else None,
            "post_trial_daily_mb": int(trial_cfg["post_trial_daily_mb"]) if sub.kind in ("trial", "free") else None,
            "used_traffic_bytes": used_traffic_bytes,
            "max_devices": sub.max_devices,
            "group_ids": list(sub.group_ids or []),
            "has_gaming": 7 in (sub.group_ids or []) and sub.kind == "paid",
        }

    email_hash = hash_identifier(auth.user.email, settings.HASH_PEPPER)
    prior_claim = await db.scalar(
        select(TrialClaim).where(
            (TrialClaim.email_hash == email_hash) | (TrialClaim.device_id_hash == auth.device.device_id_hash)
        )
    )
    trial_eligible = (
        bool(trial_cfg.get("trial_enabled", True))
        and prior_claim is None
        and sub_payload is None
    )

    # Use the same single source of truth as login & slot binding
    max_devices, _ = await resolve_account_device_limit(db, auth.user.id, now=now)
    devices_used = await count_active_user_devices(db, auth.user.id)

    support_row = await db.get(AppSetting, "support")
    support_url = (
        str(support_row.value_json.get("support_telegram_url"))
        if support_row
        and isinstance(support_row.value_json, dict)
        and support_row.value_json.get("support_telegram_url")
        else settings.SUPPORT_TELEGRAM_URL
    )

    slots = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == auth.user.id, PanelAccount.status != "deleted"
            )
        )
    ).all()
    slots_ready = bool(slots) and all(bool(acc.encrypted_sub_url) and acc.status == "active" for acc in slots)
    provisioning_status = await resolve_provisioning_status(db, auth.user.id)
    if provisioning_status == "none" and slots_ready:
        provisioning_status = "provisioned"

    return MeResponse(
        user_id=auth.user.id,
        email=auth.user.email,
        subscription=sub_payload,
        provisioning_status=provisioning_status,
        trial_eligible=trial_eligible,
        devices_used=devices_used,
        max_devices=max_devices,
        show_no_logs_claim=bool(trial_cfg.get("show_no_logs_claim", settings.SHOW_NO_LOGS_CLAIM)),
        support_handle=settings.SUPPORT_HANDLE,
        support_telegram_url=support_url,
    )


@router.get("/devices", response_model=list[DeviceResponse])
async def list_devices(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
) -> list[DeviceResponse]:
    rows = (
        await db.scalars(
            select(Device)
            .where(Device.user_id == auth.user.id, Device.is_revoked.is_(False))
            .order_by(Device.last_seen_at.desc())
        )
    ).all()
    return [
        DeviceResponse(
            id=d.id,
            device_label=d.device_label,
            platform=d.platform,
            slot_index=d.slot_index,
            is_current=(d.id == auth.device.id),
            can_remove=(d.id != auth.device.id),
            last_seen_at=d.last_seen_at,
        )
        for d in rows
    ]


@router.post("/devices/bind", response_model=BindDeviceResponse)
async def bind_device(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> BindDeviceResponse:
    """Explicitly and idempotently bind the current device to an available subscription slot."""
    try:
        panel_acc = await bind_device_slot(
            db=db,
            user=auth.user,
            device=auth.device,
            panel_client=panel_client,
            settings=settings,
        )
    except ProvisioningError as exc:
        detail: dict[str, Any] = {"code": exc.code, "message": str(exc)}
        headers: Optional[dict[str, str]] = None
        if exc.retry_after_seconds is not None:
            detail["retry_after_seconds"] = exc.retry_after_seconds
            headers = {"Retry-After": str(exc.retry_after_seconds)}
        raise HTTPException(status_code=exc.status_code, detail=detail, headers=headers)
    return BindDeviceResponse(
        bound=True,
        device_id=auth.device.id,
        slot_index=panel_acc.slot_index,
    )


@router.delete("/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT, response_model=None)
async def delete_device(
    device_id: str,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
) -> Response:
    if device_id == auth.device.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "CURRENT_DEVICE_NOT_REMOVABLE",
                "message": "You cannot remove the device you are currently signed in on. Sign out or delete your account instead.",
            },
        )
    try:
        await remove_device_slot(db=db, user=auth.user, target_device_id=device_id, panel_client=panel_client)
    except ProvisioningError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/account/delete", status_code=status.HTTP_200_OK)
async def account_delete(
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, bool]:
    await delete_user_account(
        db=db, user=auth.user, panel_client=panel_client, settings=settings
    )
    return {"deleted": True}


# -------------------- Servers (Normalized, ETag, Zero Panel Leakage) --------------------

@router.get("/servers")
async def get_servers(
    response: Response,
    if_none_match: Optional[str] = Header(default=None),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> Any:
    now = datetime.now(timezone.utc)
    sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == auth.user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(Subscription.expires_at.desc())
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Active subscription required")

    allowed_groups = {int(g) for g in (sub.group_ids or [])}
    if sub.kind in ("trial", "free"):
        # Defense-in-depth: trial and post-trial free allowance NEVER get Gaming group 7
        allowed_groups.discard(7)

    # Load DB category rules
    db_rules = (
        await db.scalars(select(CategoryRule).where(CategoryRule.is_active.is_(True)))
    ).all()
    rule_specs = [
        CategoryRuleSpec(
            category_slug=r.category_slug,
            name_fa=r.name_fa,
            name_en=r.name_en,
            subtitle_fa=r.subtitle_fa,
            subtitle_en=r.subtitle_en,
            match_type=r.match_type,
            match_value=r.match_value,
            priority=r.priority,
            sort_order=r.sort_order,
            is_active=r.is_active,
        )
        for r in db_rules
    ]

    # Fetch probe mapping from cache (tag -> group_id metadata ONLY; never handed to users as credentials!)
    probe_servers: list[RawProbeServer] = []
    stale = False
    updated_at: Optional[str] = None
    try:
        probe_servers, stale, updated_at = await panel_client.get_cached_probe_catalog()
    except Exception:
        stale = True
    tag_to_group: dict[str, int] = {
        str(p.raw_entry.get("tag", "")): p.group_id for p in probe_servers
    }

    # Strictly read-only: require the device to have an explicitly bound slot (via POST /v1/devices/bind)
    panel_acc = await db.scalar(
        select(PanelAccount).where(
            PanelAccount.user_id == auth.user.id,
            PanelAccount.device_id == auth.device.id,
            PanelAccount.status == "active",
        )
    )
    if panel_acc is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Device is not bound to an active slot. Call POST /v1/devices/bind first.",
        )

    if panel_acc.status != "active" or not panel_acc.encrypted_sub_url:
        # The slot exists but the panel side has not finished provisioning it. This is a
        # retry-later condition, not "no servers for your plan": say so, and give the
        # client a concrete interval instead of an unlabelled empty list.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PROVISIONING_PENDING",
                "message": "Server configuration for this device is still being provisioned. Please retry shortly.",
                "provisioning_status": "pending",
                "retry_after_seconds": PANEL_BACKOFF_BASE_SECONDS,
            },
            headers={"Retry-After": str(PANEL_BACKOFF_BASE_SECONDS)},
        )

    raw_user_servers: list[RawProbeServer] = []
    unmapped_groups = 0
    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    try:
        sub_url = encryptor.decrypt(panel_acc.encrypted_sub_url)
        user_singbox = await panel_client.fetch_singbox_subscription(
            sub_url,
            cache_key=f"user_{panel_acc.id}",
        )
        for section, entry in extract_proxy_entries(user_singbox):
            raw_tag = str(entry.get("tag", ""))
            # Fail closed: an outbound whose group cannot be proven from panel metadata is
            # dropped (and counted), never defaulted to the base group. The previous
            # `tag_to_group.get(raw_tag, 1)` labelled unknown nodes — gaming included —
            # as group 1, which trial accounts are also allowed to use.
            mapped_group = resolve_group_id(
                raw_tag,
                entry,
                tag_to_group=tag_to_group,
                panel_client=panel_client,
            )
            if mapped_group is None:
                unmapped_groups += 1
                continue
            # The entitlement filter is applied after attribution, inside
            # normalize_server_catalog(allowed_group_ids=...), so a node whose group the
            # plan does not include is dropped there — which is also what keeps the
            # NO_SERVERS_AVAILABLE vs NO_SERVERS_FOR_PLAN distinction meaningful.
            raw_user_servers.append(RawProbeServer(group_id=mapped_group, section=section, raw_entry=entry))
    except Exception:
        # Fail closed: NEVER fall back to internal probe_servers credentials!
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server configuration is temporarily unavailable. Please retry shortly.",
        )

    if unmapped_groups and not raw_user_servers and not tag_to_group:
        # The probe catalog is empty (first run, or the panel never answered) and the
        # subscription carries no group metadata: we cannot label anything, which is an
        # upstream problem, not "this plan has no servers".
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "CATALOG_METADATA_UNAVAILABLE",
                "message": "Server groups are not known yet. Please retry shortly.",
            },
            headers={"Retry-After": "30"},
        )

    catalog = normalize_server_catalog(
        raw_servers=raw_user_servers,
        rules=rule_specs or None,
        allowed_group_ids=allowed_groups,
        stale=stale,
        updated_at=updated_at or now.isoformat(),
    )
    if unmapped_groups:
        catalog["dropped_unmapped"] = unmapped_groups
    if not raw_user_servers:
        catalog["reason"] = (
            "CATALOG_METADATA_UNAVAILABLE" if unmapped_groups and not tag_to_group else "NO_SERVERS_AVAILABLE"
        )
    elif not catalog.get("servers"):
        catalog["reason"] = "NO_SERVERS_FOR_PLAN"

    etag = compute_catalog_etag(catalog)
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = "private, max-age=60"
    if if_none_match and if_none_match.strip() == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers={"ETag": etag})

    return catalog


@router.get("/servers/diagnostics")
async def servers_diagnostics(
    admin: AdminUser = Depends(get_current_admin),
    user_id: str = Query(..., min_length=1, max_length=36, description="Target user id to diagnose."),
    device_id: Optional[str] = Query(default=None, max_length=255, description="Limit to a bound device (optional)."),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """
    Operator-facing view of what /v1/servers produces for a target user.

    Admin-only: this endpoint is never reachable with a regular device token.
    Output is intentionally limited to counts, kind/metadata-safe fields and
    reason codes — raw upstream tags, group ids, addresses and credentials are
    never exposed, even to an admin caller.
    """
    now = datetime.now(timezone.utc)
    target = await db.scalar(select(User).where(User.id == user_id))
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == target.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(Subscription.expires_at.desc())
    )
    panel_query = select(PanelAccount).where(
        PanelAccount.user_id == target.id,
        PanelAccount.status == "active",
    )
    if device_id:
        panel_query = panel_query.where(PanelAccount.device_id == device_id)
    panel_acc = await db.scalar(panel_query)

    group_ids: list[int] = list(getattr(sub, "group_ids", []) or [])

    report: dict[str, Any] = {
        "user_id": target.id,
        "subscription": {
            "present": sub is not None,
            "kind": getattr(sub, "kind", None),
            "group_count": len(group_ids),
        },
        "panel_account": {
            "present": panel_acc is not None,
            "has_sub_url": bool(panel_acc and panel_acc.encrypted_sub_url),
        },
        "upstream": {},
        "catalog": {},
        "problems": [],
    }

    probe_servers, stale, _updated = [], True, None
    try:
        probe_servers, stale, _updated = await panel_client.get_cached_probe_catalog()
    except Exception as exc:  # pragma: no cover - network dependent
        report["problems"].append(f"probe catalog failed: {type(exc).__name__}")

    tag_to_group = {str(p.raw_entry.get("tag", "")): p.group_id for p in probe_servers}

    raw_entries: list[tuple[str, str, dict[str, Any]]] = []
    if panel_acc and panel_acc.encrypted_sub_url:
        encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
        try:
            sub_url = encryptor.decrypt(panel_acc.encrypted_sub_url)
            user_singbox = await panel_client.fetch_singbox_subscription(
                sub_url, cache_key=f"user_{panel_acc.id}"
            )
            raw_entries = [
                (section, str(entry.get("tag", "")), entry)
                for section, entry in extract_proxy_entries(user_singbox)
            ]
        except Exception as exc:
            report["problems"].append(f"subscription fetch failed: {type(exc).__name__}")

    type_counts: dict[str, int] = {}
    unmatched_tag_count = 0
    supported = 0
    for section, tag, entry in raw_entries:
        ptype = str(entry.get("type", "")).lower().strip()
        type_counts[ptype or "<missing>"] = type_counts.get(ptype or "<missing>", 0) + 1
        if ptype in {"vless", "shadowsocks", "wireguard"}:
            supported += 1
        if tag not in tag_to_group:
            unmatched_tag_count += 1

    report["upstream"] = {
        "probe_tags_seen": len(tag_to_group),
        "stale": stale,
        "entries": len(raw_entries),
        "supported_entries": supported,
        "unmatched_tag_count": unmatched_tag_count,
        "types": type_counts,
    }
    report["catalog"] = {
        "total_entries": len(raw_entries),
        "supported_entries": supported,
        "unsupported_entries": len(raw_entries) - supported,
    }

    if not sub:
        report["problems"].append("no active subscription for this user")
    if not panel_acc:
        report["problems"].append("this device has no bound panel account (call POST /v1/devices/bind)")
    if raw_entries and supported == 0:
        report["problems"].append(
            f"none of the {len(raw_entries)} subscription entries use a supported proxy type "
            f"(got {sorted(type_counts)})"
        )
    if unmatched_tag_count:
        report["problems"].append(
            f"{unmatched_tag_count} tag(s) are absent from the probe catalog, so they map to group 1"
        )

    return report


@router.get("/connectivity/probe", include_in_schema=False)
async def connectivity_probe(request: Request) -> Response:
    """
    Response the Android app uses to prove the tunnel actually carries traffic.

    The body carries the exit address the request arrived from. The app compares it
    with the address it saw before connecting: same address means the traffic never
    left through the proxy, which is exactly the "green but nothing works" case.
    Only the peer IP is touched; nothing about the caller is stored.
    """
    exit_ip = get_client_ip(request)
    return Response(
        content=b"pong " + exit_ip.encode("utf-8", "ignore"),
        media_type="text/plain",
        headers={"Cache-Control": "no-store, max-age=0"},
    )


# -------------------- Trial & Plans --------------------

@router.post("/trial/claim", status_code=status.HTTP_201_CREATED)
async def claim_trial(
    body: TrialClaimRequest,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    verifier: Optional[PlayIntegrityVerifier] = Depends(get_integrity_verifier),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    sec_policy = await get_security_policy(db, settings)
    await _check_attestation(
        limiter=limiter,
        integrity_token=body.integrity_token,
        integrity_nonce=body.integrity_nonce,
        settings=settings,
        enforce=bool(sec_policy.get("play_integrity_enforce", settings.PLAY_INTEGRITY_ENFORCE)),
        verifier=verifier,
    )

    try:
        sub = await claim_free_trial(
            db=db,
            user=auth.user,
            device=auth.device,
            panel_client=panel_client,
            settings=settings,
        )
    except ProvisioningError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": str(exc)},
        )
    except PanelClientError as exc:
        logger.warning("Trial provisioning failed at upstream panel (%s)", type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "PANEL_PROVISIONING_FAILED",
                "message": "Trial is recorded but panel provisioning failed; retry from support tools.",
            },
        ) from exc

    trial_cfg = await get_trial_settings(db, settings)
    return {
        "claimed": True,
        "kind": sub.kind,
        "trial_phase": "trial",
        "expires_at": sub.expires_at.isoformat(),
        "data_limit_bytes": sub.data_limit_bytes,
        "traffic_resets_daily": True,
        "trial_days": int(trial_cfg["trial_days"]),
        "trial_daily_mb": int(trial_cfg["trial_daily_mb"]),
        "post_trial_daily_mb": int(trial_cfg["post_trial_daily_mb"]),
        "daily_limit_mb": int(trial_cfg["trial_daily_mb"]),
        "group_ids": list(sub.group_ids or []),
        "max_devices": sub.max_devices,
        "has_gaming": 7 in (sub.group_ids or []),
    }


@router.get("/plans", response_model=list[PlanResponse])
async def list_plans(
    db: AsyncSession = Depends(get_db),
) -> list[PlanResponse]:
    plans = (
        await db.scalars(
            select(Plan).where(Plan.is_active.is_(True)).order_by(Plan.sort_order.asc())
        )
    ).all()
    return [
        PlanResponse(
            id=p.id,
            code=p.code,
            name_fa=p.name_fa,
            name_en=p.name_en,
            duration_days=p.duration_days,
            max_devices=p.max_devices,
            is_unlimited=(p.data_limit_bytes is None),
            price_toman=p.price_toman,
        )
        for p in plans
    ]


# -------------------- Orders & Tetra98 Payments --------------------

@router.post("/orders", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def create_order(
    body: CreateOrderRequest,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
    settings: Settings = Depends(get_settings),
) -> OrderResponse:
    try:
        await limiter.hit(f"create_order:{auth.user.id}", limit=10, window_seconds=600)
    except RateLimitExceeded as exc:
        raise _handle_rate_limit(exc)

    # Capture the identity immediately — ORM attributes can expire during the
    # commit/rollback paths below, which would break synchronous attribute access.
    auth_user_id = str(auth.user.id)
    auth_user_email = auth.user.email

    raw_idem_key = (idempotency_key_header or body.client_order_id or "").strip() or None
    if raw_idem_key is not None and len(raw_idem_key) > 128:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "INVALID_IDEMPOTENCY_KEY", "message": "Idempotency key must be <= 128 characters"},
        )

    plan = await db.scalar(
        select(Plan).where((Plan.id == body.plan_id) | (Plan.code == body.plan_id), Plan.is_active.is_(True))
    )
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    now = datetime.now(timezone.utc)

    # Idempotent replay: the same (user, idempotency key) always resolves to the
    # ORIGINAL durable intent — it never creates a second order. Recovery from a
    # failed/lost gateway call is NOT done by retrying create_payment here (the
    # gateway may already hold the payment); the intent row is finalized by the
    # signed webhook (see _process_tetra98_webhook) instead.
    if raw_idem_key is not None:
        existing_idem = await db.scalar(
            select(Order).where(
                Order.user_id == auth_user_id,
                Order.idempotency_key == raw_idem_key,
            )
        )
        if existing_idem is not None:
            if (
                existing_idem.status == "paid"
                or existing_idem.expires_at > now
                or existing_idem.created_at >= (now - timedelta(minutes=30))
            ):
                return _serialize_order(existing_idem)

    # Refuse a duplicate concurrent unexpired pending order for the same (user, plan).
    # - Provisioned (gateway already created the payment): 409 + order id, as before.
    # - Pending but never provisioned (gateway call failed / response lost): resume on
    #   the same row — never a second gateway payment. The webhook finalizes it.
    existing_pending = await db.scalar(
        select(Order)
        .where(
            Order.user_id == auth_user_id,
            Order.plan_id == plan.id,
            Order.status == "pending",
            Order.expires_at > now,
        )
        .order_by(Order.created_at.desc())
    )
    if existing_pending is not None:
        if existing_pending.gateway_token:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "PENDING_ORDER_EXISTS",
                    "message": "An active pending order already exists for this plan. Complete or wait for it to expire.",
                    "order_id": existing_pending.id,
                    "order_code": existing_pending.order_code,
                },
            )
        return _serialize_order(existing_pending)

    base_amount_toman = int(plan.price_toman)
    discount_toman = 0
    bonus_days = 0
    promo_code_id: Optional[str] = None

    if body.discount_code:
        normalized_code = body.discount_code.strip().upper()
        promo = await db.scalar(select(PromoCode).where(PromoCode.code == normalized_code))
        if not promo or not promo.is_active:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or inactive promo code")
        if promo.expires_at is not None and promo.expires_at <= now:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Promo code has expired")
        already_redeemed = await db.scalar(
            select(PromoRedemption.id).where(
                PromoRedemption.promo_code_id == promo.id,
                PromoRedemption.user_id == auth_user_id,
            )
        )
        if already_redeemed:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Promo code already used by this account")

        # `PromoRedemption` is the authoritative paid-settlement ledger. The
        # denormalized counter is maintained for admin display, but must not block
        # checkouts if it drifts from the ledger (abandoned orders never redeem).
        redemption_count = await db.scalar(
            select(func.count(PromoRedemption.id)).where(PromoRedemption.promo_code_id == promo.id)
        )
        if int(redemption_count or 0) >= promo.max_uses:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Promo code usage limit reached")

        promo_code_id = promo.id
        if promo.kind == "percent":
            pct = max(1, min(90, int(promo.value)))
            discount_toman = (base_amount_toman * pct) // 100
        elif promo.kind == "bonus_days":
            bonus_days = max(1, min(90, int(promo.value)))

    amount_toman = max(1000, base_amount_toman - discount_toman)
    amount_rial = amount_toman * 10  # Tetra98 v1 requires IRR (Rials)

    # Durable intent: commit the pending row BEFORE the gateway call. A crash,
    # timeout or lost response leaves this row behind so a retry resumes on the
    # same row instead of creating a duplicate order / payment.
    order = Order(
        order_code=generate_order_code(),
        user_id=auth_user_id,
        plan_id=plan.id,
        idempotency_key=raw_idem_key,
        amount_toman=amount_toman,
        amount_rial=amount_rial,
        promo_code_id=promo_code_id,
        discount_toman=discount_toman,
        bonus_days=bonus_days,
        currency="IRR",
        status="pending",
        gateway_provider="tetra98",
        gateway_token=None,
        payment_url=None,
        expires_at=now + timedelta(minutes=30),
    )
    db.add(order)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        # A concurrent request won the unique (user_id, idempotency_key) insert;
        # resume on its row instead of creating a duplicate intent.
        if raw_idem_key is not None:
            raced = await db.scalar(
                select(Order).where(
                    Order.user_id == auth_user_id,
                    Order.idempotency_key == raw_idem_key,
                )
            )
            if raced is not None:
                return _serialize_order(raced)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "ORDER_CONFLICT", "message": "Duplicate order request detected. Please retry."},
        )

    return await _provision_intent(
        db=db,
        order_id=str(order.id),
        plan=plan,
        auth_user_email=auth_user_email,
        payment_provider=payment_provider,
        settings=settings,
    )


async def _provision_intent(
    *,
    db: AsyncSession,
    order_id: str,
    plan: Plan,
    auth_user_email: str,
    payment_provider: PaymentProvider,
    settings: Settings,
) -> OrderResponse:
    """
    Attempt the gateway payment for a committed pending Order (durable intent).

    Concurrency: the row is locked FOR UPDATE so two concurrent requests cannot
    both create gateway payments for the same order; the loser re-reads the row
    after the winner commits and returns the already-provisioned order.
    On failure the Order row stays pending with gateway_token=None — the caller
    (replay / webhook) resumes it; the intent is never destroyed.
    """
    locked = await db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if locked is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    order = locked
    if order.gateway_token:
        return _serialize_order(order)

    now = datetime.now(timezone.utc)
    # PAYMENT_BASE_URL exists because Tetra98 only accepts a callback/webhook host
    # that matches the gateway's registered website (422 INVALID_CALLBACK).
    callback_url = f"{settings.payment_public_base_url}/v1/payments/callback"
    webhook_url = f"{settings.payment_public_base_url}/v1/payments/webhook"
    try:
        gw = await payment_provider.create_payment(
            order_code=order.order_code,
            amount_rial=order.amount_rial,
            callback_url=callback_url,
            webhook_url=webhook_url,
            description=f"Persia Ping — {plan.name_en}",
            customer_email=auth_user_email,
        )
    except HTTPException:
        raise
    except Exception as exc:
        # The client only needs a stable code; the operator needs the gateway's
        # own message (bad key, sandbox/production mix-up, rejected amount ...).
        # The log filter redacts anything shaped like `key=value`, so build the
        # message as plain prose instead of using %-style logging arguments.
        code = str(getattr(exc, "code", "GATEWAY_UNAVAILABLE") or "GATEWAY_UNAVAILABLE")
        safe_detail = str(exc).replace("=", " ")[:200]
        logger.warning(
            f"Payment gateway failed for order {order.order_code}"
            f" (gateway code {code}, status {getattr(exc, 'status_code', 502)}): {safe_detail}"
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Gateway error: {code}",
        )

    expires_at = now + timedelta(minutes=30)
    if gw.expires_at:
        try:
            expires_at = datetime.fromisoformat(gw.expires_at.replace("Z", "+00:00"))
        except ValueError:
            pass

    order.gateway_token = gw.token
    order.payment_url = gw.payment_url
    order.expires_at = expires_at
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        # A concurrent writer committed a different token for the same intent;
        # the canonical row wins.
        raced = await db.scalar(select(Order).where(Order.id == order_id))
        if raced is not None:
            return _serialize_order(raced)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "ORDER_CONFLICT", "message": "Duplicate order request detected. Please retry."},
        )
    await db.refresh(order)
    return _serialize_order(order)


@router.get("/orders/{order_id}", response_model=OrderResponse)
async def get_order_status(
    order_id: str,
    auth: AuthContext = Depends(get_current_auth),
    db: AsyncSession = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> OrderResponse:
    order = await db.scalar(
        select(Order).where(
            (Order.id == order_id) | (Order.order_code == order_id),
            Order.user_id == auth.user.id,
        )
    )
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    now = datetime.now(timezone.utc)
    # If still pending, check server-side via Tetra98 POST /payments/{token}/verify (never trust client!)
    if order.status == "pending" and order.gateway_token:
        try:
            verify_resp = await payment_provider.verify_payment(order.gateway_token)
            gw_status = str(verify_resp.get("status", "")).lower()
            if gw_status == "paid":
                valid, _ = validate_tetra98_settlement(
                    payload=verify_resp,
                    expected_order_code=order.order_code,
                    expected_amount_rial=order.amount_rial,
                    allow_sandbox=settings.TETRA98_SANDBOX,
                )
                if valid:
                    await fulfill_paid_order_idempotently(
                        db=db,
                        order=order,
                        gateway_ref=order.gateway_token,
                        gateway_payload=verify_resp,
                        webhook_event_id=None,
                        panel_client=panel_client,
                        settings=settings,
                    )
            elif gw_status == "expired":
                order.status = "expired"
                await db.commit()
        except PaymentProviderError:
            pass

    if order.status == "pending" and order.expires_at <= now:
        order.status = "expired"
        await db.commit()

    return OrderResponse(
        id=order.id,
        order_code=order.order_code,
        plan_id=order.plan_id,
        amount_toman=order.amount_toman,
        amount_rial=order.amount_rial,
        discount_toman=order.discount_toman,
        bonus_days=order.bonus_days,
        currency=order.currency,
        status=order.status,
        payment_url=order.payment_url,
        expires_at=order.expires_at,
        paid_at=order.paid_at,
    )


@router.get("/payments/callback")
async def payment_return_callback(
    token: str = Query(min_length=4, max_length=128),
    status_param: Optional[str] = Query(default=None, alias="status"),  # Ignored for trust; informational only
    db: AsyncSession = Depends(get_db),
    payment_provider: PaymentProvider = Depends(get_payment_provider),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    """
    Browser redirect landing from Tetra98 Custom Tab.
    Per Tetra98 v1 docs: NEVER trust ?status=. Always call POST /payments/{token}/verify server-side.
    """
    _ = status_param  # Explicitly unused for fulfillment decisions
    order = await db.scalar(select(Order).where(Order.gateway_token == token))
    result_state = "unknown"
    order_id_param = ""

    if order:
        order_id_param = order.id
        if order.status == "paid":
            result_state = "paid"
        else:
            try:
                verify_resp = await payment_provider.verify_payment(token)
                valid, _ = validate_tetra98_settlement(
                    payload=verify_resp,
                    expected_order_code=order.order_code,
                    expected_amount_rial=order.amount_rial,
                    allow_sandbox=settings.TETRA98_SANDBOX,
                )
                if valid:
                    await fulfill_paid_order_idempotently(
                        db=db,
                        order=order,
                        gateway_ref=token,
                        gateway_payload=verify_resp,
                        webhook_event_id=None,
                        panel_client=panel_client,
                        settings=settings,
                    )
                    result_state = "paid"
                else:
                    gw_status = str(verify_resp.get("status", "pending")).lower()
                    if gw_status == "expired":
                        order.status = "expired"
                        await db.commit()
                    result_state = gw_status
            except PaymentProviderError:
                result_state = "pending"

    query = urlencode({"order_id": order_id_param, "state": result_state})
    return RedirectResponse(url=f"{settings.APP_DEEP_LINK_SCHEME}?{query}", status_code=status.HTTP_302_FOUND)


async def _process_tetra98_webhook(
    request: Request,
    db: AsyncSession,
    panel_client: PanelClient,
    settings: Settings,
) -> dict[str, Any]:
    raw_body = await request.body()
    sig_header = request.headers.get("X-TetraPay-Signature", "")
    event_header = request.headers.get("X-TetraPay-Event", "")
    event_id_header = request.headers.get("X-TetraPay-Event-Id", "")
    sandbox_header = request.headers.get("X-TetraPay-Sandbox")

    if not verify_tetra98_webhook_signature(
        raw_body=raw_body,
        signature_header=sig_header,
        webhook_secret=settings.TETRA98_WEBHOOK_SECRET,
    ):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook signature")

    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Malformed JSON body")

    event_name = str(payload.get("event") or event_header)
    event_id = str(payload.get("event_id") or event_id_header) or None
    if event_name != "payment.paid":
        return {"accepted": True, "ignored_event": event_name}

    token = str(payload.get("token", "")).strip()
    order_code = str(payload.get("order_id", "")).strip()
    order = await db.scalar(
        select(Order).where(Order.order_code == order_code, Order.gateway_token == token)
    )
    if not order:
        # Lost-response recovery: the gateway created the payment but the create
        # response was lost before the durable intent was backfilled with the
        # token. The signed webhook still carries (order_id, token), so match the
        # pending, never-provisioned intent by order_code and backfill the token.
        # Settlement validation + idempotent fulfillment then do the rest.
        unprovisioned = await db.scalar(
            select(Order).where(
                Order.order_code == order_code,
                Order.gateway_token.is_(None),
            )
        )
        if unprovisioned is not None:
            unprovisioned.gateway_token = token
            await db.commit()
            order = unprovisioned
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")

    valid, reason = validate_tetra98_settlement(
        payload=payload,
        expected_order_code=order.order_code,
        expected_amount_rial=order.amount_rial,
        allow_sandbox=settings.TETRA98_SANDBOX,
        sandbox_header=sandbox_header,
    )
    if not valid:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Settlement rejected: {reason}")

    newly_fulfilled, _ = await fulfill_paid_order_idempotently(
        db=db,
        order=order,
        gateway_ref=token,
        gateway_payload=payload,
        webhook_event_id=event_id,
        panel_client=panel_client,
        settings=settings,
    )
    return {"accepted": True, "fulfilled": newly_fulfilled}


@router.post("/payments/callback")
async def payment_webhook_callback(
    request: Request,
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    return await _process_tetra98_webhook(request, db, panel_client, settings)


@router.post("/payments/webhook")
async def payment_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    return await _process_tetra98_webhook(request, db, panel_client, settings)


# -------------------- Health --------------------

@router.get("/health")
async def health_check(
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    db_ok = False
    try:
        await db.execute(select(1))
        db_ok = True
    except Exception:
        db_ok = False

    if not db_ok:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"status": "degraded", "database": "error"},
        )
    return {"status": "ok", "database": "ok"}
