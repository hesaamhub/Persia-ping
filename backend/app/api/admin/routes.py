from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import logging
import secrets
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import JSONResponse
from sqlalchemy import desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_client_ip,
    get_current_admin,
    get_panel_client,
    get_rate_limiter,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import RateLimitExceeded, RateLimiter
from app.core.security_primitives import (
    build_totp_qr_svg,
    build_totp_uri,
    generate_backup_codes,
    generate_totp_secret,
    hash_backup_code,
    hash_password,
    normalize_email,
    verify_backup_code,
    verify_password,
    verify_totp_code_with_step,
)
from app.db.session import get_db
from app.models import (
    AdminUser,
    AppSetting,
    AuditLog,
    CategoryRule,
    Device,
    Order,
    PanelAccount,
    PanelSyncJob,
    Payment,
    Plan,
    PromoCode,
    RefreshToken,
    ServerNode,
    Subscription,
    User,
)
from app.schemas.api import (
    AdminBlockUserRequest,
    AdminCategoryRuleRequest,
    AdminConfirmTotpRequest,
    AdminCreateUserRequest,
    AdminExtendUserRequest,
    AdminLoginRequest,
    AdminManualOrderRequest,
    AdminMarkOrderPaidRequest,
    AdminOperatorCreateRequest,
    AdminOperatorUpdateRequest,
    AdminPlanCreateRequest,
    AdminPlanUpdateRequest,
    AdminPromoCreateRequest,
    AdminPromoUpdateRequest,
    AdminRemoteConfigUpdate,
    AdminSecurityPolicyUpdate,
    AdminServerNodeCreateRequest,
    AdminServerNodeUpdateRequest,
    AdminSupportSettingsUpdate,
    AdminTrialSettingsUpdate,
    AdminUpdateUserSubscriptionRequest,
)
from app.services.auth_service import FieldEncryptor, create_access_token
from app.services.normalizer import (
    CategoryRuleSpec,
    RawProbeServer,
    normalize_server_catalog,
)
from app.services.panel_client import PanelClient
from app.services.panel_sync import (
    PANEL_BACKOFF_BASE_SECONDS,
    PROVISION,
    REVOKE,
    account_provisioning_payload,
    dedup_key,
    enqueue_panel_job,
    process_panel_sync_jobs,
)
from app.services.provisioning import (
    ProvisioningError,
    _ensure_panel_slots,
    delete_user_account,
    fulfill_paid_order_idempotently,
    get_trial_settings,
    normalize_trial_settings,
    retry_failed_panel_revocations,
)
from app.services.security_policy import (
    enforce_admin_ip_allowlist,
    get_security_policy,
    parse_cidrs,
)

router = APIRouter(prefix="/admin/api", tags=["admin"])
logger = logging.getLogger(__name__)
_DUMMY_ADMIN_PASSWORD_HASH: str | None = None

DEFAULT_REMOTE_CONFIG: dict[str, Any] = {
    "email_otp_enabled": False,
    "min_supported_version": "1.0.0",
    "latest_version": "1.0.0",
    "force_update": False,
    "maintenance_mode": False,
    "maintenance_message": "",
    "broadcast_banner_enabled": False,
    "broadcast_banner_fa": "",
    "broadcast_banner_en": "",
}


def _require_roles(admin: AdminUser, *allowed_roles: str) -> None:
    role = getattr(admin, "role", "super_admin") or "super_admin"
    if role == "super_admin":
        return
    if role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{role}' is not permitted to perform this action",
        )


def _serialize_admin(admin: AdminUser) -> dict[str, Any]:
    role = getattr(admin, "role", "super_admin") or "super_admin"
    return {
        "id": admin.id,
        "username": admin.username,
        "email": admin.email,
        "role": role,
        "totp_enabled": admin.totp_enabled,
        "is_active": admin.is_active,
        "created_at": admin.created_at.isoformat() if admin.created_at else None,
        "last_login_at": admin.last_login_at.isoformat() if admin.last_login_at else None,
    }


async def _count_pending_failed_revocations(db: AsyncSession) -> int:
    total = await db.scalar(
        select(func.count(PanelAccount.id)).where(PanelAccount.needs_revoke_retry.is_(True))
    )
    return int(total or 0)


async def _panel_sync_metrics(db: AsyncSession) -> dict[str, int]:
    """Outbox depth by state — what an operator needs to see before users complain."""
    rows = (
        await db.execute(
            select(PanelSyncJob.status, func.count(PanelSyncJob.id)).group_by(PanelSyncJob.status)
        )
    ).all()
    counts = {str(state): int(total) for state, total in rows}
    return {
        "pending_jobs": counts.get("pending", 0),
        "failed_jobs": counts.get("failed", 0),
        "succeeded_jobs": counts.get("succeeded", 0),
        "superseded_jobs": counts.get("superseded", 0),
    }


async def _build_normalized_catalog_snapshot(
    db: AsyncSession,
    panel_client: PanelClient,
    settings: Settings,
) -> dict[str, Any]:
    panel_configured = bool(settings.PANEL_BASE_URL.strip())
    circuit = getattr(panel_client, "circuit_state", "closed")
    raw_servers: list[RawProbeServer] = []
    stale = True
    last_probe_at: Optional[str] = None

    peek_fn = getattr(panel_client, "peek_probe_snapshot", None)
    if callable(peek_fn):
        try:
            raw_servers, stale, last_probe_at = await peek_fn()
        except Exception:
            raw_servers, stale, last_probe_at = [], True, None

    db_rules = (await db.scalars(select(CategoryRule).where(CategoryRule.is_active.is_(True)))).all()
    specs = [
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
    normalized = normalize_server_catalog(raw_servers=raw_servers, rules=specs or None) if raw_servers else {"categories": []}
    categories = normalized.get("categories", [])
    servers_by_category = [
        {
            "slug": c.get("slug", ""),
            "name_en": c.get("name_en", ""),
            "name_fa": c.get("name_fa", ""),
            "count": len(c.get("servers", [])),
        }
        for c in categories
    ]
    total_servers = sum(item["count"] for item in servers_by_category)

    if not panel_configured:
        panel_reachable: Optional[bool] = False
    elif circuit != "closed":
        panel_reachable = False
    elif last_probe_at is not None:
        panel_reachable = not stale
    else:
        panel_reachable = None

    return {
        "panel_configured": panel_configured,
        "panel_reachable": panel_reachable,
        "circuit": circuit,
        "last_probe_at": last_probe_at,
        "stale": stale,
        "total_servers": total_servers,
        "servers_by_category": servers_by_category,
        "categories": categories,
    }


# -------------------- Admin Auth with Mandatory TOTP 2FA --------------------

@router.post("/auth/login")
async def admin_login(
    body: AdminLoginRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    ip = get_client_ip(request)
    sec_policy = await get_security_policy(db, settings)
    enforce_admin_ip_allowlist(ip, sec_policy)
    login_limit = max(3, int(sec_policy.get("rate_limit_login_per_5m", 10)))
    admin_ttl = max(5, int(sec_policy.get("admin_session_ttl_minutes", settings.JWT_ACCESS_TTL_MINUTES)))

    username = body.username.strip()
    # casefold, not lower: the two admin endpoints must derive identical rate-limit
    # buckets for the same account, otherwise casing splits the attacker's budget.
    username_key = username.casefold()
    try:
        # Before password verification only apply per-IP throttling: a username
        # keyed limit here lets an attacker remotely lock out that administrator.
        await limiter.hit(f"admin_login:{ip}", limit=login_limit, window_seconds=300)
    except RateLimitExceeded as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        )

    admin = await _verify_admin_password(db, username=username, password=body.password, settings=settings)
    if admin is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")

    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)

    # First-run TOTP 2FA enrollment required before issuing any admin token
    if not admin.totp_enabled:
        if not admin.totp_secret_encrypted:
            raw_secret = generate_totp_secret()
            admin.totp_secret_encrypted = encryptor.encrypt(raw_secret)
            await db.commit()
        else:
            raw_secret = encryptor.decrypt(admin.totp_secret_encrypted)
        totp_uri = build_totp_uri(raw_secret, admin.username)
        return {
            "totp_setup_required": True,
            "totp_uri": totp_uri,
            # A scannable QR is what most authenticator apps accept; the raw URI is
            # unreadable to them and much easier to mistype when copied by hand.
            "totp_qr_svg": build_totp_qr_svg(totp_uri),
            "totp_secret": raw_secret,
        }

    if not body.totp_code and not body.backup_code:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="2FA code is required")

    # Tight per-IP and per-account TOTP verification rate limit (prevents brute force)
    try:
        await limiter.hit(f"admin_totp_ip:{ip}", limit=5, window_seconds=300)
        await limiter.hit(f"admin_totp_user:{username_key}", limit=5, window_seconds=300)
    except RateLimitExceeded as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many 2FA verification attempts. Please try again later.",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        )

    audit_action = "admin.login"
    if body.backup_code:
        stored_hashes = list(admin.backup_codes_hashes or [])
        matched_idx = verify_backup_code(body.backup_code, stored_hashes, settings.HASH_PEPPER)
        if matched_idx is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid backup recovery code")
        stored_hashes.pop(matched_idx)
        admin.backup_codes_hashes = stored_hashes
        audit_action = "admin.login_backup_code"
    else:
        raw_secret = encryptor.decrypt(admin.totp_secret_encrypted or "")
        matched_step = verify_totp_code_with_step(raw_secret, body.totp_code or "")
        if matched_step is None:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA code")
        if admin.totp_last_step is not None and matched_step <= admin.totp_last_step:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="2FA code already used; wait for the next 30-second code",
            )
        admin.totp_last_step = matched_step

    admin.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action=audit_action,
            target_type="admin",
            target_id=admin.id,
            metadata_json={"backup_codes_remaining": len(admin.backup_codes_hashes or [])},
        )
    )
    await db.commit()

    token = create_access_token(
        user_id=admin.id,
        device_id="admin-web",
        settings=settings,
        role="admin",
        ttl_minutes=admin_ttl,
        session_version=admin.session_version,
    )
    return {
        "totp_setup_required": False,
        "access_token": token,
        "token_type": "bearer",
        "expires_in_seconds": admin_ttl * 60,
        "admin": _serialize_admin(admin),
    }


async def _verify_admin_password(
    db: AsyncSession,
    *,
    username: str,
    password: str,
    settings: Settings,
) -> Optional[AdminUser]:
    """Shared, timing-equalised credential check for the two admin login entry points.

    Both POST /auth/login and POST /auth/totp/confirm verify the same password, so they
    must fail the same way and cost the same:

    * the username is looked up case-insensitively after the same normalisation the
      stored value went through, so ``Admin`` and ``admin`` cannot be distinguished —
      and cannot be used as separate rate-limit buckets;
    * an unknown username still runs one full PBKDF2 against a dummy hash of identical
      cost, so response time does not reveal whether an account exists;
    * PBKDF2 (600k iterations) never runs on the event loop — it is offloaded to a
      thread and the loop stays responsive while it runs.

    Returns the AdminUser on success, or None on any credential failure. The caller is
    responsible for raising the single canonical 401.
    """
    global _DUMMY_ADMIN_PASSWORD_HASH
    normalized = username.strip().casefold()
    admin = await db.scalar(
        select(AdminUser).where(func.lower(AdminUser.username) == normalized, AdminUser.is_active.is_(True))
    )
    if _DUMMY_ADMIN_PASSWORD_HASH is None:
        _DUMMY_ADMIN_PASSWORD_HASH = await asyncio.to_thread(hash_password, secrets.token_urlsafe(32))
    candidate_hash = admin.password_hash if admin is not None else _DUMMY_ADMIN_PASSWORD_HASH
    password_ok = await asyncio.to_thread(verify_password, password, candidate_hash)
    if admin is None or not password_ok:
        return None
    # Transparently upgrade hashes written with a weaker work factor.
    try:
        stored_iterations = int(admin.password_hash.split("$", 2)[1])
    except (IndexError, ValueError):
        stored_iterations = 0
    if stored_iterations < 600_000:
        admin.password_hash = await asyncio.to_thread(hash_password, password)
        await db.commit()
    return admin


@router.post("/auth/totp/confirm")
async def admin_confirm_totp(
    body: AdminConfirmTotpRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    limiter: RateLimiter = Depends(get_rate_limiter),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    ip = get_client_ip(request)
    sec_policy = await get_security_policy(db, settings)
    enforce_admin_ip_allowlist(ip, sec_policy)
    admin_ttl = max(5, int(sec_policy.get("admin_session_ttl_minutes", settings.JWT_ACCESS_TTL_MINUTES)))

    username = body.username.strip()
    # Same normalisation as the password check and the login route, so "Admin" and
    # "admin" cannot be used to split one attacker's budget across two buckets.
    username_key = username.casefold()
    try:
        await limiter.hit(f"admin_totp_confirm_ip:{ip}", limit=5, window_seconds=300)
        if username_key:
            await limiter.hit(f"admin_totp_confirm_user:{username_key}", limit=5, window_seconds=300)
    except RateLimitExceeded as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many 2FA confirmation attempts. Please try again later.",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        )

    # Shared with POST /auth/login: constant-cost lookup + PBKDF2 off the event loop, so
    # an unknown username cannot be distinguished by latency or by CPU load on the loop.
    admin = await _verify_admin_password(db, username=username, password=body.password, settings=settings)
    if admin is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if admin.totp_enabled:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="2FA is already enabled")
    if not admin.totp_secret_encrypted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Start login first to generate 2FA secret")

    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    raw_secret = encryptor.decrypt(admin.totp_secret_encrypted)
    matched_step = verify_totp_code_with_step(raw_secret, body.totp_code)
    if matched_step is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 2FA verification code")

    backup_codes = generate_backup_codes(count=8)
    admin.totp_enabled = True
    admin.totp_last_step = matched_step
    admin.backup_codes_hashes = [hash_backup_code(c, settings.HASH_PEPPER) for c in backup_codes]
    admin.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.totp_enabled",
            target_type="admin",
            target_id=admin.id,
            metadata_json={"backup_codes_issued": len(backup_codes)},
        )
    )
    await db.commit()

    token = create_access_token(
        user_id=admin.id,
        device_id="admin-web",
        settings=settings,
        role="admin",
        ttl_minutes=admin_ttl,
        session_version=admin.session_version,
    )
    return {
        "totp_enabled": True,
        "access_token": token,
        "token_type": "bearer",
        "expires_in_seconds": admin_ttl * 60,
        "backup_codes": backup_codes,
        "admin": _serialize_admin(admin),
    }


@router.get("/me")
async def admin_me(admin: AdminUser = Depends(get_current_admin)) -> dict[str, Any]:
    return _serialize_admin(admin)


# -------------------- Overview & Launch Readiness --------------------

@router.get("/overview")
async def admin_overview(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _ = admin
    now = datetime.now(timezone.utc)

    users = (await db.scalars(select(User).where(User.status != "deleted"))).all()
    subs = (await db.scalars(select(Subscription))).all()
    orders = (await db.scalars(select(Order))).all()
    plans = (await db.scalars(select(Plan))).all()
    rules = (await db.scalars(select(CategoryRule))).all()
    promos = (await db.scalars(select(PromoCode))).all()
    nodes = (await db.scalars(select(ServerNode))).all()
    admins = (await db.scalars(select(AdminUser).where(AdminUser.is_active.is_(True)))).all()
    recent_logs = (
        await db.scalars(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(8))
    ).all()

    trial_cfg = await get_trial_settings(db, settings)
    support_row = await db.get(AppSetting, "support")
    support_url = (
        str(support_row.value_json.get("support_telegram_url", ""))
        if support_row and isinstance(support_row.value_json, dict)
        else settings.SUPPORT_TELEGRAM_URL
    )
    remote_row = await db.get(AppSetting, "remote_config")
    remote_cfg = (
        {**DEFAULT_REMOTE_CONFIG, **remote_row.value_json}
        if remote_row and isinstance(remote_row.value_json, dict)
        else dict(DEFAULT_REMOTE_CONFIG)
    )

    latest_sub_by_user: dict[str, Subscription] = {}
    for s in subs:
        prev = latest_sub_by_user.get(s.user_id)
        if prev is None or s.expires_at > prev.expires_at:
            latest_sub_by_user[s.user_id] = s

    active_users = sum(1 for u in users if u.status == "active")
    blocked_users = sum(1 for u in users if u.status == "blocked")
    paid_users = sum(
        1
        for u in users
        if u.status == "active"
        and (sub := latest_sub_by_user.get(u.id)) is not None
        and sub.status == "active"
        and sub.kind == "paid"
        and sub.expires_at > now
    )
    trial_users = sum(
        1
        for u in users
        if u.status == "active"
        and (sub := latest_sub_by_user.get(u.id)) is not None
        and sub.status == "active"
        and sub.kind == "trial"
        and sub.expires_at > now
    )
    free_allowance_users = sum(
        1
        for u in users
        if u.status == "active"
        and (sub := latest_sub_by_user.get(u.id)) is not None
        and sub.status == "active"
        and sub.kind == "free"
        and sub.expires_at > now
    )
    denom = paid_users + trial_users + free_allowance_users
    conversion_pct = round((paid_users / max(1, denom)) * 100) if denom else 0

    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    paid_orders = [o for o in orders if o.status == "paid"]
    pending_orders = sum(1 for o in orders if o.status == "pending")
    failed_orders = sum(1 for o in orders if o.status in ("failed", "expired", "cancelled"))
    total_paid_revenue_toman = sum(int(o.amount_toman) for o in paid_orders)
    today_orders = sum(1 for o in orders if o.created_at >= today_start)
    today_paid = [
        o for o in paid_orders
        if (o.paid_at is not None and o.paid_at >= today_start) or (o.paid_at is None and o.created_at >= today_start)
    ]
    today_revenue_toman = sum(int(o.amount_toman) for o in today_paid)

    active_plans = [p for p in plans if p.is_active]
    active_rules = [r for r in rules if r.is_active]
    active_promos = [
        p for p in promos if p.is_active and (p.expires_at is None or p.expires_at > now) and p.used_count < p.max_uses
    ]
    online_nodes = [n for n in nodes if n.status == "online"]
    total_tunnels = sum(int(n.active_tunnels) for n in nodes)
    avg_load = round(sum(int(n.load_pct) for n in online_nodes) / len(online_nodes)) if online_nodes else 0
    totp_enrolled = sum(1 for a in admins if a.totp_enabled)

    catalog_snapshot = await _build_normalized_catalog_snapshot(db, panel_client, settings)
    failed_panel_revocations = await _count_pending_failed_revocations(db)
    panel_sync = await _panel_sync_metrics(db)

    trial_groups = trial_cfg.get("trial_group_ids", [1, 6])
    trial_gaming_excluded = 7 not in trial_groups

    checks = [
        {
            "id": "plans_active",
            "title": "Active subscription plans configured",
            "detail": f"{len(active_plans)} active plan(s) available for purchase",
            "passed": len(active_plans) >= 1,
            "target_tab": "plans",
        },
        {
            "id": "trial_gaming_guard",
            "title": "Trial strictly excludes Gaming Group 7",
            "detail": (
                f"Trial groups: {trial_groups} "
                f"({trial_cfg.get('trial_days', 3)}d @ {trial_cfg.get('trial_daily_mb', 1024)} MiB/day, "
                f"then {trial_cfg.get('post_trial_daily_mb', 100)} MiB/day)"
            ),
            "passed": trial_gaming_excluded,
            "target_tab": "plans",
        },
        {
            "id": "support_link",
            "title": "Telegram support link configured",
            "detail": support_url or "Missing support Telegram URL",
            "passed": support_url.startswith("https://t.me/") or support_url.startswith("https://telegram.me/"),
            "target_tab": "plans",
        },
        {
            "id": "category_rules",
            "title": "Server normalization category rules active",
            "detail": f"{len(active_rules)} active normalization rule(s)",
            "passed": len(active_rules) >= 1,
            "target_tab": "rules",
        },
        {
            "id": "panel_upstream",
            "title": "Upstream reseller panel API configured",
            "detail": (
                f"Circuit {catalog_snapshot['circuit']} · {catalog_snapshot['total_servers']} probed server(s)"
                if catalog_snapshot["panel_configured"]
                else "PANEL_BASE_URL is not configured on backend"
            ),
            "passed": bool(catalog_snapshot["panel_configured"]),
            "target_tab": "servers",
        },
        {
            "id": "admin_2fa",
            "title": "All active operators enrolled in TOTP 2FA",
            "detail": f"{totp_enrolled}/{len(admins)} active operator(s) have 2FA enabled",
            "passed": len(admins) > 0 and totp_enrolled == len(admins),
            "target_tab": "security",
        },
        {
            "id": "panel_sync_queue",
            "title": "No panel synchronisation work is stuck",
            "detail": (
                f"{panel_sync['pending_jobs']} queued, {panel_sync['failed_jobs']} exhausted"
                if panel_sync["pending_jobs"] or panel_sync["failed_jobs"]
                else "Panel outbox is empty"
            ),
            "passed": panel_sync["failed_jobs"] == 0,
            "target_tab": "servers",
        },
        {
            "id": "maintenance_off",
            "title": "App maintenance kill-switch disabled",
            "detail": "Maintenance mode is OFF (live traffic allowed)" if not remote_cfg.get("maintenance_mode") else "Maintenance mode is currently ON",
            "passed": not bool(remote_cfg.get("maintenance_mode")),
            "target_tab": "growth",
        },
    ]

    return {
        "metrics": {
            "total_paid_revenue_toman": total_paid_revenue_toman,
            "today_revenue_toman": today_revenue_toman,
            "today_orders": today_orders,
            "today_paid_orders": len(today_paid),
            "paid_orders": len(paid_orders),
            "pending_orders": pending_orders,
            "failed_orders": failed_orders,
            "total_users": len(users),
            "active_users": active_users,
            "paid_users": paid_users,
            "trial_users": trial_users,
            "free_allowance_users": free_allowance_users,
            "blocked_users": blocked_users,
            "conversion_rate_pct": conversion_pct,
            "online_nodes": len(online_nodes),
            "total_nodes": len(nodes),
            "total_active_tunnels": total_tunnels,
            "avg_fleet_load_pct": avg_load,
            "active_promos": len(active_promos),
            "active_plans": len(active_plans),
            "active_rules": len(active_rules),
            "upstream_circuit": catalog_snapshot["circuit"],
            "panel_configured": catalog_snapshot["panel_configured"],
            "panel_reachable": catalog_snapshot["panel_reachable"],
            "last_probe_at": catalog_snapshot["last_probe_at"],
            "probe_stale": catalog_snapshot["stale"],
            "probed_servers_total": catalog_snapshot["total_servers"],
            "servers_by_category": catalog_snapshot["servers_by_category"],
            "failed_panel_revocations": failed_panel_revocations,
            "panel_sync_pending_jobs": panel_sync["pending_jobs"],
            "panel_sync_failed_jobs": panel_sync["failed_jobs"],
        },
        "gateway": {
            "provider": "tetra98",
            "configured": bool(settings.TETRA98_API_KEY.strip()),
            "webhook_configured": bool(settings.TETRA98_WEBHOOK_SECRET.strip()),
            "mode": "sandbox" if settings.TETRA98_SANDBOX else "live",
        },
        "policy": {
            "trial_enabled": bool(trial_cfg.get("trial_enabled", True)),
            "trial_days": int(trial_cfg.get("trial_days", 3)),
            "trial_daily_mb": int(trial_cfg.get("trial_daily_mb", 1024)),
            "post_trial_daily_mb": int(trial_cfg.get("post_trial_daily_mb", 100)),
            "trial_gaming_excluded": trial_gaming_excluded,
            "maintenance_mode": bool(remote_cfg.get("maintenance_mode", False)),
            "support_telegram_url": support_url,
            "totp_enrolled": totp_enrolled,
            "active_operators": len(admins),
        },
        "readiness": {
            "score": sum(1 for c in checks if c["passed"]),
            "total": len(checks),
            "checks": checks,
        },
        "recent_logs": [
            {
                "id": l.id,
                "actor_type": l.actor_type,
                "actor_id": l.actor_id,
                "action": l.action,
                "target_type": l.target_type,
                "target_id": l.target_id,
                "created_at": l.created_at.isoformat(),
            }
            for l in recent_logs
        ],
    }


# -------------------- Users Management --------------------

@router.get("/users")
async def admin_list_users(
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=200),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    stmt = select(User).order_by(desc(User.created_at)).limit(limit)
    if q:
        stmt = stmt.where(User.email.ilike(f"%{q.strip()}%"))
    users = (await db.scalars(stmt)).all()

    results = []
    for u in users:
        sub = await db.scalar(
            select(Subscription)
            .where(Subscription.user_id == u.id)
            .order_by(desc(Subscription.expires_at))
        )
        devices = (
            await db.scalars(select(Device).where(Device.user_id == u.id, Device.is_revoked.is_(False)))
        ).all()
        results.append(
            {
                "id": u.id,
                "email": u.email,
                "status": u.status,
                "risk_score": u.risk_score,
                "devices_count": len(devices),
                "subscription": (
                    {
                        "kind": sub.kind,
                        "status": sub.status,
                        "max_devices": sub.max_devices,
                        "group_ids": sub.group_ids,
                        "expires_at": sub.expires_at.isoformat(),
                    }
                    if sub
                    else None
                ),
                "created_at": u.created_at.isoformat(),
            }
        )
    return results


@router.post("/users/{user_id}/extend")
async def admin_extend_user(
    user_id: str,
    body: AdminExtendUserRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _require_roles(admin, "operations", "support")
    user = await db.get(User, user_id)
    if not user or user.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    now = datetime.now(timezone.utc)
    sub = await db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user.id, Subscription.status == "active")
        .order_by(desc(Subscription.expires_at))
    )
    groups = [1, 6, 7] if body.include_gaming else [1, 6]

    if sub and sub.kind == "paid" and sub.expires_at > now:
        sub.expires_at = sub.expires_at + timedelta(days=body.days)
        sub.kind = "paid"
        sub.data_limit_bytes = None
        sub.group_ids = groups
        requested_devices = body.max_devices if body.max_devices else sub.max_devices
        sub.max_devices = max(1, int(requested_devices))
    else:
        if sub:
            sub.status = "expired"
        sub = Subscription(
            user_id=user.id,
            plan_id=None,
            kind="paid",
            status="active",
            max_devices=max(1, int(body.max_devices or 1)),
            data_limit_bytes=None,
            group_ids=groups,
            starts_at=now,
            expires_at=now + timedelta(days=body.days),
        )
        db.add(sub)
        await db.flush()

    try:
        await _ensure_panel_slots(
            db=db,
            user=user,
            sub=sub,
            bind_device=None,
            panel_client=panel_client,
            settings=settings,
        )
    except Exception as exc:  # noqa: BLE001 - entitlement is committed, panel sync is queued
        logger.warning("panel extend deferred for user %s: %s", user.id, exc)
    provisioning = await account_provisioning_payload(db, user.id, sub)

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_extended",
            target_type="user",
            target_id=user.id,
            metadata_json={"days": body.days, "groups": groups, "expires_at": sub.expires_at.isoformat()},
        )
    )
    await db.commit()
    payload: dict[str, Any] = {
        "extended": True,
        "expires_at": sub.expires_at.isoformat(),
        "max_devices": sub.max_devices,
        **provisioning,
    }
    if provisioning.get("provisioning_status") in ("pending", "degraded"):
        payload["panel_sync_pending"] = True
        return JSONResponse(status_code=status.HTTP_202_ACCEPTED, content=payload)
    return payload


@router.post("/users/{user_id}/block")
async def admin_block_user(
    user_id: str,
    body: AdminBlockUserRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> Any:
    _require_roles(admin, "operations", "support")
    user = await db.get(User, user_id)
    if not user or user.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    now = datetime.now(timezone.utc)
    user.status = "blocked" if body.blocked else "active"

    if body.blocked:
        tokens = (
            await db.scalars(
                select(RefreshToken).where(
                    RefreshToken.user_id == user.id,
                    RefreshToken.revoked_at.is_(None),
                )
            )
        ).all()
        for tok in tokens:
            tok.revoked_at = now

    accounts = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == user.id,
                PanelAccount.status != "deleted",
            )
        )
    ).all()
    queued: list[tuple[PanelAccount, int]] = []
    for acc in accounts:
        # A new intent is a new generation: the revocation cannot be "undone" by an
        # older queued provision, and a later unblock queues its own fresh operation
        # instead of just clearing a flag and hoping the panel call is retried.
        acc.generation = int(acc.generation or 1) + 1
        if body.blocked:
            # Local revocation lands first and is durable even if the panel is down:
            # drop the cached credential, mark the slot disabled, and require the
            # session to be re-provisioned before the slot can serve traffic again.
            acc.status = "disabled"
            acc.encrypted_sub_url = None
            acc.needs_revoke_retry = True
            acc.revoke_retry_operation = REVOKE
            acc.revoke_retry_after = now
        else:
            # Unblock does NOT hand the slot back as usable: it stays 'pending' until
            # the upstream account is re-activated and a fresh subscription URL arrives.
            acc.status = "pending"
            acc.needs_revoke_retry = True
            acc.revoke_retry_operation = PROVISION
            acc.revoke_retry_after = now
        await enqueue_panel_job(
            db=db,
            user_id=user.id,
            operation=REVOKE if body.blocked else PROVISION,
            generation=acc.generation,
            subscription_id=acc.subscription_id,
            panel_account_id=acc.id,
            slot_index=acc.slot_index,
            panel_username=acc.panel_username,
            payload=(
                {}
                if body.blocked
                else {
                    "group_ids": [int(g) for g in (acc.group_ids or [])],
                    "data_limit_bytes": acc.data_limit_bytes,
                    "expires_at": acc.expires_at.isoformat(),
                    "reset_daily": False,
                }
            ),
            next_attempt_at=now,
        )
        queued.append((acc, acc.generation))

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_blocked" if body.blocked else "admin.user_unblocked",
            target_type="user",
            target_id=user.id,
            metadata_json={
                "reason": body.reason,
                "slot_count": len(accounts),
                "panel_sync": "pending",
                "generations": {str(acc.slot_index): gen for acc, gen in queued},
            },
        )
    )
    # Commit BEFORE touching the panel: the local cutoff must never be lost because an
    # upstream call raised, and the queued jobs are already durable at this point.
    await db.commit()

    still_pending: list[int] = []
    for acc, generation in queued:
        try:
            if body.blocked:
                await panel_client.revoke_user_subscription(acc.panel_username)
                succeeded = True
            else:
                resp = await panel_client.modify_user(
                    username=acc.panel_username,
                    data_limit_bytes=acc.data_limit_bytes,
                    expire=acc.expires_at,
                    group_ids=list(acc.group_ids),
                    status="active",
                )
                sub_url = str(resp.get("subscription_url", "") or "")
                # Re-activation alone is not enough: without a fresh subscription URL the
                # slot is still not usable, so the job stays queued.
                succeeded = bool(sub_url)
                if succeeded:
                    acc.encrypted_sub_url = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY).encrypt(sub_url)
                    acc.status = "active"
                    acc.needs_revoke_retry = False
                    acc.revoke_retry_operation = None
                    acc.revoke_retry_after = None
        except Exception as exc:  # noqa: BLE001 - panel outage must not lose the cutoff
            logger.warning("panel %s failed for slot %s of user %s: %s",
                           "revoke" if body.blocked else "enable", acc.slot_index, user.id, exc)
            succeeded = False

        job = await db.scalar(
            select(PanelSyncJob).where(
                PanelSyncJob.dedup_key == dedup_key(
                    acc.subscription_id, acc.slot_index,
                    REVOKE if body.blocked else PROVISION, generation,
                )
            )
        )
        if succeeded:
            if job is not None:
                job.status = "succeeded"
                job.completed_at = datetime.now(timezone.utc)
                job.last_error = None
            if body.blocked:
                # Upstream confirmed: the retry bookkeeping is no longer needed.
                acc.needs_revoke_retry = False
                acc.revoke_retry_operation = None
                acc.revoke_retry_after = None
        else:
            if job is not None:
                job.next_attempt_at = datetime.now(timezone.utc)
                job.last_error = "inline panel call failed during admin block/unblock"
            acc.needs_revoke_retry = True
            acc.revoke_retry_operation = REVOKE if body.blocked else PROVISION
            acc.revoke_retry_after = datetime.now(timezone.utc) + timedelta(seconds=PANEL_BACKOFF_BASE_SECONDS)
            still_pending.append(acc.slot_index)
        await db.commit()

    payload: dict[str, Any] = {"user_id": user.id, "status": user.status}
    if still_pending:
        # Honest answer: the local cutoff is applied, but the panel side is not yet.
        payload["panel_sync_pending"] = True
        payload["pending_slots"] = still_pending
        payload["message"] = (
            "Account state updated locally; panel synchronisation is queued and will be retried."
        )
        return JSONResponse(status_code=status.HTTP_202_ACCEPTED, content=payload)
    return payload


@router.post("/users/{user_id}/panel/sync")
async def admin_sync_guard_user(
    user_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Idempotently provision active persisted slots on Guard after a provider migration."""
    _require_roles(admin, "operations", "support")
    if getattr(panel_client, "provider", "") != "guard":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Panel sync is only available for Guard")
    user = await db.get(User, user_id)
    if not user or user.status != "active":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active user not found")
    now = datetime.now(timezone.utc)
    sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(desc(Subscription.expires_at))
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User has no active subscription to sync")
    accounts = list((await db.scalars(
        select(PanelAccount)
        .where(PanelAccount.user_id == user.id, PanelAccount.status == "active")
        .order_by(PanelAccount.slot_index.asc())
    )).all())
    if not accounts:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User has no active panel slots to sync")

    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    try:
        for account in accounts:
            result = await panel_client.create_user(
                username=account.panel_username,
                data_limit_bytes=sub.data_limit_bytes,
                expire=sub.expires_at,
                group_ids=list(sub.group_ids or []),
                reset_daily=sub.kind in ("trial", "free"),
            )
            sub_url = str(result.get("subscription_url", ""))
            if not sub_url:
                raise RuntimeError("Guard did not return an internal subscription reference")
            account.encrypted_sub_url = encryptor.encrypt(sub_url)
            account.subscription_id = sub.id
            account.group_ids = list(sub.group_ids or [])
            account.data_limit_bytes = sub.data_limit_bytes
            account.expires_at = sub.expires_at
        db.add(AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.guard_slots_synced",
            target_type="user",
            target_id=user.id,
            metadata_json={"slot_count": len(accounts), "subscription_kind": sub.kind},
        ))
        await db.commit()
    except Exception as exc:
        await db.rollback()
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Guard provisioning failed while syncing this user's active slots",
        ) from exc
    return {"synced_slots": len(accounts), "subscription_kind": sub.kind}


@router.patch("/users/{user_id}/subscription")
async def admin_update_user_subscription(
    user_id: str,
    body: AdminUpdateUserSubscriptionRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _require_roles(admin, "operations", "support")
    user = await db.get(User, user_id)
    if not user or user.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    now = datetime.now(timezone.utc)
    sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(desc(Subscription.expires_at))
    )
    if not sub:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User has no active subscription")

    if body.include_gaming is True and sub.kind != "paid":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gaming Group 7 is strictly paid-only; extend the user to a paid plan first",
        )

    if body.max_devices is not None:
        sub.max_devices = max(1, int(body.max_devices))
    if body.include_gaming is not None and sub.kind == "paid":
        sub.group_ids = [1, 6, 7] if body.include_gaming else [1, 6]

    try:
        await _ensure_panel_slots(
            db=db,
            user=user,
            sub=sub,
            bind_device=None,
            panel_client=panel_client,
            settings=settings,
        )
    except Exception as exc:  # noqa: BLE001 - queued outbox job will finish the sync
        logger.warning("panel subscription update deferred for user %s: %s", user.id, exc)
    provisioning = await account_provisioning_payload(db, user.id, sub)

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_subscription_updated",
            target_type="user",
            target_id=user.id,
            metadata_json={"max_devices": sub.max_devices, "group_ids": sub.group_ids},
        )
    )
    await db.commit()
    payload = {
        "user_id": user.id,
        "kind": sub.kind,
        "max_devices": sub.max_devices,
        "group_ids": sub.group_ids,
        "expires_at": sub.expires_at.isoformat(),
        **provisioning,
    }
    if provisioning.get("provisioning_status") in ("pending", "degraded"):
        payload["panel_sync_pending"] = True
        return JSONResponse(status_code=status.HTTP_202_ACCEPTED, content=payload)
    return payload


@router.post("/users/{user_id}/devices/revoke-all")
async def admin_revoke_all_user_devices(
    user_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations", "support")
    user = await db.get(User, user_id)
    if not user or user.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    now = datetime.now(timezone.utc)
    devices = (
        await db.scalars(select(Device).where(Device.user_id == user.id, Device.is_revoked.is_(False)))
    ).all()
    for dev in devices:
        dev.is_revoked = True
        dev.slot_index = None
        dev.last_slot_unbound_at = now

    tokens = (
        await db.scalars(
            select(RefreshToken).where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        )
    ).all()
    for tok in tokens:
        tok.revoked_at = now

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_devices_revoked_all",
            target_type="user",
            target_id=user.id,
            metadata_json={"revoked_devices": len(devices), "revoked_tokens": len(tokens)},
        )
    )
    await db.commit()
    return {"user_id": user.id, "revoked_devices": len(devices)}


@router.delete(
    "/users/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
async def admin_delete_user(
    user_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> None:
    _require_roles(admin)  # super_admin only
    user = await db.get(User, user_id)
    if not user or user.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    await delete_user_account(
        db=db, user=user, panel_client=panel_client, settings=settings
    )
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_deleted",
            target_type="user",
            target_id=user.id,
            metadata_json={"purged": True},
        )
    )
    await db.commit()


# -------------------- Orders --------------------

@router.get("/orders")
async def admin_list_orders(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=200),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    stmt = select(Order).order_by(desc(Order.created_at)).limit(limit)
    if status_filter:
        stmt = stmt.where(Order.status == status_filter)
    orders = (await db.scalars(stmt)).all()

    user_ids = {o.user_id for o in orders}
    plan_ids = {o.plan_id for o in orders}
    users_map = {
        u.id: u
        for u in (await db.scalars(select(User).where(User.id.in_(user_ids)))).all()
    } if user_ids else {}
    plans_map = {
        p.id: p
        for p in (await db.scalars(select(Plan).where(Plan.id.in_(plan_ids)))).all()
    } if plan_ids else {}

    q_norm = q.strip().lower() if q else ""
    out = []
    for o in orders:
        payment = await db.scalar(select(Payment).where(Payment.order_id == o.id))
        u = users_map.get(o.user_id)
        p = plans_map.get(o.plan_id)
        user_email = u.email if u else None
        plan_name_en = p.name_en if p else None
        plan_code = p.code if p else None
        if q_norm and q_norm not in (o.order_code or "").lower() and q_norm not in (user_email or "").lower():
            continue
        out.append(
            {
                "id": o.id,
                "order_code": o.order_code,
                "user_id": o.user_id,
                "user_email": user_email,
                "plan_id": o.plan_id,
                "plan_code": plan_code,
                "plan_name_en": plan_name_en,
                "amount_toman": o.amount_toman,
                "amount_rial": o.amount_rial,
                "discount_toman": int(getattr(o, "discount_toman", 0) or 0),
                "bonus_days": int(getattr(o, "bonus_days", 0) or 0),
                "status": o.status,
                "gateway_provider": o.gateway_provider,
                "method": payment.method if payment else None,
                "masked_card": payment.masked_card if payment else None,
                "created_at": o.created_at.isoformat(),
                "paid_at": o.paid_at.isoformat() if o.paid_at else None,
            }
        )
    return out


@router.post("/orders/manual", status_code=status.HTTP_201_CREATED)
async def admin_create_manual_order(
    body: AdminManualOrderRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _require_roles(admin, "finance")
    user = await db.get(User, body.user_id)
    if not user or user.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    plan = await db.get(Plan, body.plan_id)
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    now = datetime.now(timezone.utc)
    order_code = f"PP-MAN-{secrets.token_hex(4).upper()}"
    order = Order(
        order_code=order_code,
        user_id=user.id,
        plan_id=plan.id,
        amount_toman=plan.price_toman,
        amount_rial=plan.price_toman * 10,
        currency="IRR",
        status="pending",
        gateway_provider="manual",
        expires_at=now + timedelta(hours=1),
    )
    db.add(order)
    await db.commit()
    await db.refresh(order)

    try:
        _, fulfilled = await fulfill_paid_order_idempotently(
            db=db,
            order=order,
            gateway_ref=f"manual_{order_code}",
            gateway_payload={"method": body.method, "sandbox": False},
            webhook_event_id=f"admin_manual_{order_code}",
            panel_client=panel_client,
            settings=settings,
        )
    except ProvisioningError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.manual_order_recorded",
            target_type="order",
            target_id=fulfilled.id,
            metadata_json={
                "order_code": fulfilled.order_code,
                "user_id": user.id,
                "plan_code": plan.code,
                "amount_toman": fulfilled.amount_toman,
                "method": body.method,
                "note": body.note,
            },
        )
    )
    await db.commit()
    return {
        "id": fulfilled.id,
        "order_code": fulfilled.order_code,
        "user_id": user.id,
        "user_email": user.email,
        "plan_id": plan.id,
        "plan_code": plan.code,
        "plan_name_en": plan.name_en,
        "amount_toman": fulfilled.amount_toman,
        "status": fulfilled.status,
        "method": body.method,
        "paid_at": fulfilled.paid_at.isoformat() if fulfilled.paid_at else None,
    }


@router.post("/orders/{order_id}/mark-paid")
async def admin_mark_order_paid(
    order_id: str,
    body: AdminMarkOrderPaidRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _require_roles(admin, "finance")
    order = await db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
    if order.status == "paid":
        return {"id": order.id, "order_code": order.order_code, "status": "paid", "newly_fulfilled": False}
    if order.status not in {"pending", "expired"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot mark order in status '{order.status}' as paid",
        )

    try:
        newly_fulfilled, fulfilled = await fulfill_paid_order_idempotently(
            db=db,
            order=order,
            gateway_ref=f"admin_verify_{order.order_code}_{secrets.token_hex(3)}",
            gateway_payload={"method": body.method, "sandbox": settings.TETRA98_SANDBOX},
            webhook_event_id=f"admin_verify_{order.id}",
            panel_client=panel_client,
            settings=settings,
        )
    except ProvisioningError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.order_marked_paid",
            target_type="order",
            target_id=fulfilled.id,
            metadata_json={"order_code": fulfilled.order_code, "method": body.method, "note": body.note},
        )
    )
    await db.commit()
    return {
        "id": fulfilled.id,
        "order_code": fulfilled.order_code,
        "status": fulfilled.status,
        "newly_fulfilled": newly_fulfilled,
        "paid_at": fulfilled.paid_at.isoformat() if fulfilled.paid_at else None,
    }


# -------------------- Plans & Trial Settings --------------------

@router.get("/plans")
async def admin_list_plans(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    plans = (await db.scalars(select(Plan).order_by(Plan.sort_order.asc()))).all()
    return [
        {
            "id": p.id,
            "code": p.code,
            "name_fa": p.name_fa,
            "name_en": p.name_en,
            "duration_days": p.duration_days,
            "max_devices": p.max_devices,
            "group_ids": p.group_ids,
            "price_toman": p.price_toman,
            "is_active": p.is_active,
        }
        for p in plans
    ]


@router.put("/plans/{plan_id}")
async def admin_update_plan(
    plan_id: str,
    body: AdminPlanUpdateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "finance")
    plan = await db.get(Plan, plan_id)
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found")

    if body.name_fa is not None:
        plan.name_fa = body.name_fa
    if body.name_en is not None:
        plan.name_en = body.name_en
    if body.price_toman is not None:
        plan.price_toman = body.price_toman
    if body.duration_days is not None:
        plan.duration_days = body.duration_days
    if body.max_devices is not None:
        plan.max_devices = body.max_devices
    if body.is_active is not None:
        plan.is_active = body.is_active

    groups_changed = False
    if body.group_ids is not None and list(plan.group_ids or []) != list(body.group_ids):
        # Decision (ADR-007 in docs/adr/README.md): a plan's group list is an entitlement
        # template, copied onto the subscription when an order is created. Editing it changes FUTURE orders only; already-issued subscriptions
        # keep the groups they were sold with, so a price/entitlement fix cannot silently
        # revoke a paid customer's Gaming access mid-period. Revoking an existing
        # subscription stays an explicit action: PATCH /users/{id}/subscription.
        groups_changed = True
        plan.group_ids = list(body.group_ids)

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.plan_updated",
            target_type="plan",
            target_id=plan.id,
            metadata_json={
                "price_toman": plan.price_toman,
                "max_devices": plan.max_devices,
                "is_active": plan.is_active,
                "group_ids": plan.group_ids,
                "group_ids_changed": groups_changed,
                "affects": "future orders only; existing subscriptions unchanged" if groups_changed else "n/a",
            },
        )
    )
    await db.commit()
    return {
        "id": plan.id,
        "price_toman": plan.price_toman,
        "max_devices": plan.max_devices,
        "name_fa": plan.name_fa,
        "name_en": plan.name_en,
        "group_ids": list(plan.group_ids or []),
        "groups_apply_to": "future_orders",
    }


@router.get("/settings/trial")
async def admin_get_trial_settings(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _ = admin
    return await get_trial_settings(db, settings)


@router.put("/settings/trial")
async def admin_update_trial_settings(
    body: AdminTrialSettingsUpdate,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "finance", "operations")
    payload = normalize_trial_settings(
        {
            "trial_enabled": body.trial_enabled,
            "trial_days": body.trial_days,
            "trial_daily_mb": body.trial_daily_mb,
            "post_trial_daily_mb": body.post_trial_daily_mb,
            "trial_group_ids": [1, 6],  # Strictly Global+ (1) and Iran Gateway (6); Gaming (7) paid-only
            "show_no_logs_claim": body.show_no_logs_claim,
        },
        default_show_no_logs=body.show_no_logs_claim,
    )
    row = await db.get(AppSetting, "trial")
    if row:
        row.value_json = payload
    else:
        db.add(AppSetting(key="trial", value_json=payload))

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.trial_settings_updated",
            target_type="settings",
            target_id="trial",
            metadata_json=payload,
        )
    )
    await db.commit()
    return payload


@router.get("/settings/support")
async def admin_get_support_settings(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _ = admin
    row = await db.get(AppSetting, "support")
    if row and isinstance(row.value_json, dict) and row.value_json.get("support_telegram_url"):
        return {"support_telegram_url": str(row.value_json["support_telegram_url"])}
    return {"support_telegram_url": settings.SUPPORT_TELEGRAM_URL}


@router.put("/settings/support")
async def admin_update_support_settings(
    body: AdminSupportSettingsUpdate,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations", "support")
    payload = {"support_telegram_url": body.support_telegram_url.strip()}
    row = await db.get(AppSetting, "support")
    if row:
        row.value_json = payload
    else:
        db.add(AppSetting(key="support", value_json=payload))

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.support_settings_updated",
            target_type="settings",
            target_id="support",
            metadata_json=payload,
        )
    )
    await db.commit()
    return payload


# -------------------- Category Rules & Normalization Preview --------------------

@router.get("/category-rules")
async def admin_list_category_rules(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    rules = (
        await db.scalars(select(CategoryRule).order_by(CategoryRule.sort_order.asc(), desc(CategoryRule.priority)))
    ).all()
    return [
        {
            "id": r.id,
            "category_slug": r.category_slug,
            "name_fa": r.name_fa,
            "name_en": r.name_en,
            "subtitle_fa": r.subtitle_fa,
            "subtitle_en": r.subtitle_en,
            "match_type": r.match_type,
            "match_value": r.match_value,
            "priority": r.priority,
            "sort_order": r.sort_order,
            "is_active": r.is_active,
        }
        for r in rules
    ]


@router.post("/category-rules", status_code=status.HTTP_201_CREATED)
async def admin_create_category_rule(
    body: AdminCategoryRuleRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations")
    rule = CategoryRule(**body.model_dump())
    db.add(rule)
    await db.flush()
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.category_rule_created",
            target_type="category_rule",
            target_id=rule.id,
            metadata_json={"category_slug": rule.category_slug, "match_type": rule.match_type},
        )
    )
    await db.commit()
    return {"id": rule.id, **body.model_dump()}


@router.put("/category-rules/{rule_id}")
async def admin_update_category_rule(
    rule_id: str,
    body: AdminCategoryRuleRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations")
    rule = await db.get(CategoryRule, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category rule not found")
    for k, v in body.model_dump().items():
        setattr(rule, k, v)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.category_rule_updated",
            target_type="category_rule",
            target_id=rule.id,
            metadata_json={"category_slug": rule.category_slug},
        )
    )
    await db.commit()
    return {"id": rule.id, **body.model_dump()}


@router.delete(
    "/category-rules/{rule_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
async def admin_delete_category_rule(
    rule_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    _require_roles(admin, "operations")
    rule = await db.get(CategoryRule, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category rule not found")
    await db.delete(rule)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.category_rule_deleted",
            target_type="category_rule",
            target_id=rule_id,
            metadata_json={},
        )
    )
    await db.commit()


@router.post("/normalizer/preview")
async def admin_preview_normalizer(
    samples: list[dict[str, Any]],
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """Dry-run current DB category rules against sample raw panel server tags."""
    _ = admin
    db_rules = (await db.scalars(select(CategoryRule).where(CategoryRule.is_active.is_(True)))).all()
    specs = [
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
    raw = [
        RawProbeServer(
            group_id=int(s.get("group_id", 1)),
            section=str(s.get("section", "outbounds")),
            raw_entry={"tag": str(s.get("tag", "")), "type": str(s.get("type", "vless"))},
        )
        for s in samples[:50]
    ]
    return normalize_server_catalog(raw_servers=raw, rules=specs or None)


@router.get("/audit-logs")
async def admin_audit_logs(
    q: Optional[str] = Query(default=None, max_length=120),
    before_id: Optional[str] = Query(default=None, max_length=64),
    limit: int = Query(default=100, ge=1, le=500),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    stmt = select(AuditLog).order_by(desc(AuditLog.created_at), desc(AuditLog.id)).limit(limit)
    if q:
        stmt = stmt.where(AuditLog.action.ilike(f"%{q.strip()}%"))
    if before_id:
        cursor = await db.get(AuditLog, before_id.strip())
        if cursor is not None:
            stmt = stmt.where(
                or_(
                    AuditLog.created_at < cursor.created_at,
                    (AuditLog.created_at == cursor.created_at) & (AuditLog.id < cursor.id),
                )
            )
    rows = (await db.scalars(stmt)).all()
    return [
        {
            "id": r.id,
            "actor_type": r.actor_type,
            "actor_id": r.actor_id,
            "action": r.action,
            "target_type": r.target_type,
            "target_id": r.target_id,
            "metadata": r.metadata_json,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


# -------------------- Manual User Provisioning & Device Revocation --------------------

@router.post("/users", status_code=status.HTTP_201_CREATED)
async def admin_create_user(
    body: AdminCreateUserRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _require_roles(admin, "operations", "support")
    email = normalize_email(body.email)
    existing = await db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="User with this email already exists")

    user = User(email=email, email_verified=True, status="active", risk_score=0)
    db.add(user)
    await db.flush()

    sub_payload = None
    effective_max_devices = max(1, int(body.max_devices))
    if body.days > 0:
        now = datetime.now(timezone.utc)
        groups = [1, 6, 7] if body.include_gaming else [1, 6]
        sub = Subscription(
            user_id=user.id,
            plan_id=None,
            kind="paid",
            status="active",
            max_devices=effective_max_devices,
            data_limit_bytes=None,
            group_ids=groups,
            starts_at=now,
            expires_at=now + timedelta(days=body.days),
        )
        db.add(sub)
        await db.flush()
        provisioning = None
        try:
            await _ensure_panel_slots(
                db=db,
                user=user,
                sub=sub,
                bind_device=None,
                panel_client=panel_client,
                settings=settings,
            )
        except Exception as exc:  # noqa: BLE001 - the user row is already committed
            # Never pretend the panel side worked. The local account/subscription and its
            # queued outbox jobs survive; the worker finishes the job.
            logger.warning("provisioning deferred for new user %s: %s", user.id, exc)
        provisioning = await account_provisioning_payload(db, user.id, sub)
        sub_payload = {
            "kind": sub.kind,
            "status": sub.status,
            "max_devices": sub.max_devices,
            "group_ids": sub.group_ids,
            "expires_at": sub.expires_at.isoformat(),
            **provisioning,
        }

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_created",
            target_type="user",
            target_id=user.id,
            metadata_json={"email": user.email, "days": body.days, "max_devices": effective_max_devices},
        )
    )
    await db.commit()
    payload = {
        "id": user.id,
        "email": user.email,
        "status": user.status,
        "risk_score": user.risk_score,
        "devices_count": 0,
        "subscription": sub_payload,
        "created_at": user.created_at.isoformat(),
    }
    if (sub_payload or {}).get("provisioning_status") in ("pending", "degraded"):
        payload["panel_sync_pending"] = True
    return payload


@router.get("/users/{user_id}/devices")
async def admin_list_user_devices(
    user_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    user = await db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    devices = (
        await db.scalars(select(Device).where(Device.user_id == user_id).order_by(desc(Device.last_seen_at)))
    ).all()
    return [
        {
            "id": d.id,
            "device_label": d.device_label,
            "platform": d.platform,
            "slot_index": d.slot_index,
            "is_revoked": d.is_revoked,
            "last_integrity_verdict": d.last_integrity_verdict,
            "last_seen_at": d.last_seen_at.isoformat(),
        }
        for d in devices
    ]


@router.delete(
    "/users/{user_id}/devices/{device_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
async def admin_revoke_user_device(
    user_id: str,
    device_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    _require_roles(admin, "operations", "support")
    dev = await db.scalar(select(Device).where(Device.id == device_id, Device.user_id == user_id))
    if not dev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    now = datetime.now(timezone.utc)
    dev.is_revoked = True
    dev.slot_index = None
    dev.last_slot_unbound_at = now
    tokens = (
        await db.scalars(
            select(RefreshToken).where(RefreshToken.device_id == device_id, RefreshToken.revoked_at.is_(None))
        )
    ).all()
    for tok in tokens:
        tok.revoked_at = now
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.device_revoked",
            target_type="device",
            target_id=device_id,
            metadata_json={"user_id": user_id},
        )
    )
    await db.commit()


# -------------------- Plan Creation --------------------

@router.post("/plans", status_code=status.HTTP_201_CREATED)
async def admin_create_plan(
    body: AdminPlanCreateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "finance")
    existing = await db.scalar(select(Plan).where(Plan.code == body.code))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Plan code already exists")
    existing_plans = (await db.scalars(select(Plan))).all()
    plan = Plan(
        code=body.code,
        name_fa=body.name_fa,
        name_en=body.name_en,
        duration_days=body.duration_days,
        max_devices=body.max_devices,
        data_limit_bytes=None,
        group_ids=list(body.group_ids),
        price_toman=body.price_toman,
        is_active=body.is_active,
        sort_order=len(existing_plans) + 1,
    )
    db.add(plan)
    await db.flush()
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.plan_created",
            target_type="plan",
            target_id=plan.id,
            metadata_json={"code": plan.code, "price_toman": plan.price_toman, "group_ids": plan.group_ids},
        )
    )
    await db.commit()
    return {
        "id": plan.id,
        "code": plan.code,
        "name_fa": plan.name_fa,
        "name_en": plan.name_en,
        "duration_days": plan.duration_days,
        "max_devices": plan.max_devices,
        "group_ids": plan.group_ids,
        "price_toman": plan.price_toman,
        "is_active": plan.is_active,
    }


# -------------------- Server Fleet & Upstream Probe --------------------

def _serialize_node(n: ServerNode) -> dict[str, Any]:
    return {
        "id": n.id,
        "country_code": n.country_code,
        "country_en": n.country_en,
        "city_en": n.city_en,
        "group_id": n.group_id,
        "protocol": n.protocol,
        "host": n.host,
        "ping_ms": n.ping_ms,
        "load_pct": n.load_pct,
        "active_tunnels": n.active_tunnels,
        "max_tunnels": n.max_tunnels,
        "status": n.status,
        "updated_at": n.updated_at.isoformat(),
    }


@router.get("/servers")
async def admin_list_servers(
    group_id: Optional[int] = Query(default=None),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    stmt = select(ServerNode).order_by(ServerNode.group_id.asc(), ServerNode.country_en.asc())
    if group_id is not None:
        stmt = stmt.where(ServerNode.group_id == group_id)
    nodes = (await db.scalars(stmt)).all()
    return [_serialize_node(n) for n in nodes]


@router.post("/servers", status_code=status.HTTP_201_CREATED)
async def admin_create_server(
    body: AdminServerNodeCreateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations")
    if body.group_id not in (1, 6, 7):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="group_id must be 1, 6, or 7")
    host = body.host.strip().lower()
    existing = await db.scalar(select(ServerNode).where(ServerNode.host == host))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Server node with this host already exists")
    node = ServerNode(
        country_code=body.country_code.upper(),
        country_en=body.country_en.strip(),
        city_en=body.city_en.strip(),
        group_id=body.group_id,
        protocol=body.protocol.strip(),
        host=host,
        ping_ms=body.ping_ms,
        load_pct=0,
        active_tunnels=0,
        max_tunnels=body.max_tunnels,
        status="online",
    )
    db.add(node)
    await db.flush()
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.server_node_added",
            target_type="server_node",
            target_id=node.id,
            metadata_json={"host": node.host, "group_id": node.group_id},
        )
    )
    await db.commit()
    return _serialize_node(node)


@router.patch("/servers/{node_id}")
async def admin_update_server(
    node_id: str,
    body: AdminServerNodeUpdateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations")
    node = await db.get(ServerNode, node_id)
    if not node:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server node not found")
    if body.status is not None:
        node.status = body.status
    if body.ping_ms is not None:
        node.ping_ms = body.ping_ms
    if body.load_pct is not None:
        node.load_pct = body.load_pct
    if body.active_tunnels is not None:
        node.active_tunnels = body.active_tunnels
    if body.max_tunnels is not None:
        node.max_tunnels = body.max_tunnels
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.server_node_updated",
            target_type="server_node",
            target_id=node.id,
            metadata_json={"host": node.host, "status": node.status},
        )
    )
    await db.commit()
    return _serialize_node(node)


@router.delete(
    "/servers/{node_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
async def admin_delete_server(
    node_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    _require_roles(admin, "operations")
    node = await db.get(ServerNode, node_id)
    if not node:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server node not found")
    host = node.host
    await db.delete(node)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.server_node_deleted",
            target_type="server_node",
            target_id=node_id,
            metadata_json={"host": host},
        )
    )
    await db.commit()


@router.get("/catalog")
async def admin_get_probed_catalog(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _ = admin
    snapshot = await _build_normalized_catalog_snapshot(db, panel_client, settings)
    failed_revocations = await _count_pending_failed_revocations(db)
    return {
        **snapshot,
        "failed_revocations": failed_revocations,
    }


@router.post("/servers/probe")
async def admin_probe_upstream(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _require_roles(admin, "operations")
    probed_count = 0
    probe_status = "skipped_no_panel_url"
    if settings.PANEL_BASE_URL:
        try:
            catalog, stale, _ = await panel_client.refresh_probe_catalog()
            probed_count = len(catalog) if isinstance(catalog, list) else 0
            probe_status = "stale" if stale else "ok"
        except Exception as exc:
            probe_status = f"error:{type(exc).__name__}"
    snapshot = await _build_normalized_catalog_snapshot(db, panel_client, settings)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.upstream_probed",
            target_type="panel",
            target_id="probe",
            metadata_json={"status": probe_status, "count": probed_count},
        )
    )
    await db.commit()
    return {
        "status": probe_status,
        "probed_servers": probed_count,
        "circuit": panel_client.circuit_state,
        "probed_at": datetime.now(timezone.utc).isoformat(),
        "servers_by_category": snapshot["servers_by_category"],
        "categories": snapshot["categories"],
    }


@router.get("/panel/sync-jobs")
async def admin_panel_sync_jobs(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    job_status: Optional[str] = Query(default=None, alias="status"),
    user_id: Optional[str] = Query(default=None, max_length=36),
    limit: int = Query(default=100, ge=1, le=500),
) -> list[dict[str, Any]]:
    """Queue inspection: what the panel still owes, for whom, and how many tries."""
    _ = admin
    stmt = select(PanelSyncJob).order_by(PanelSyncJob.next_attempt_at.asc()).limit(limit)
    if job_status:
        stmt = stmt.where(PanelSyncJob.status == job_status)
    if user_id:
        stmt = stmt.where(PanelSyncJob.user_id == user_id)
    rows = (await db.scalars(stmt)).all()
    return [
        {
            "id": job.id,
            "user_id": job.user_id,
            "slot_index": job.slot_index,
            "operation": job.operation,
            "generation": job.generation,
            "status": job.status,
            "attempts": job.attempts,
            "max_attempts": job.max_attempts,
            "next_attempt_at": job.next_attempt_at.isoformat(),
            "last_error": job.last_error,
        }
        for job in rows
    ]


@router.post("/panel/retry-revocations")
async def admin_retry_panel_revocations(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    """Force-run the durable panel queue now instead of waiting for the next sweep."""
    _require_roles(admin, "operations")
    summary = await retry_failed_panel_revocations(db=db, panel_client=panel_client, force_due=True)
    summary["panel_sync_jobs"] = await process_panel_sync_jobs(
        db=db, panel_client=panel_client, settings=settings
    )
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.panel_revocations_retried",
            target_type="panel",
            target_id="revocations",
            metadata_json=summary,
        )
    )
    await db.commit()
    return summary


# -------------------- Promo Codes --------------------

def _serialize_promo(p: PromoCode) -> dict[str, Any]:
    return {
        "id": p.id,
        "code": p.code,
        "kind": p.kind,
        "value": p.value,
        "max_uses": p.max_uses,
        "used_count": p.used_count,
        "expires_at": p.expires_at.isoformat() if p.expires_at else None,
        "is_active": p.is_active,
        "created_at": p.created_at.isoformat(),
    }


@router.get("/promos")
async def admin_list_promos(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    rows = (await db.scalars(select(PromoCode).order_by(desc(PromoCode.created_at)))).all()
    return [_serialize_promo(p) for p in rows]


@router.post("/promos", status_code=status.HTTP_201_CREATED)
async def admin_create_promo(
    body: AdminPromoCreateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "finance", "operations")
    code = body.code.strip().upper()
    existing = await db.scalar(select(PromoCode).where(PromoCode.code == code))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Promo code already exists")
    promo = PromoCode(
        code=code,
        kind=body.kind,
        value=body.value,
        max_uses=body.max_uses,
        used_count=0,
        expires_at=body.expires_at,
        is_active=body.is_active,
    )
    db.add(promo)
    await db.flush()
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.promo_created",
            target_type="promo_code",
            target_id=promo.id,
            metadata_json={"code": promo.code, "kind": promo.kind, "value": promo.value},
        )
    )
    await db.commit()
    return _serialize_promo(promo)


@router.patch("/promos/{promo_id}")
async def admin_update_promo(
    promo_id: str,
    body: AdminPromoUpdateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "finance", "operations")
    promo = await db.get(PromoCode, promo_id)
    if not promo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Promo code not found")
    if body.is_active is not None:
        promo.is_active = body.is_active
    if body.max_uses is not None:
        promo.max_uses = body.max_uses
    if body.expires_at is not None:
        promo.expires_at = body.expires_at
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.promo_updated",
            target_type="promo_code",
            target_id=promo.id,
            metadata_json={"code": promo.code, "is_active": promo.is_active},
        )
    )
    await db.commit()
    return _serialize_promo(promo)


@router.delete(
    "/promos/{promo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
)
async def admin_delete_promo(
    promo_id: str,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> None:
    _require_roles(admin, "finance", "operations")
    promo = await db.get(PromoCode, promo_id)
    if not promo:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Promo code not found")
    code = promo.code
    await db.delete(promo)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.promo_deleted",
            target_type="promo_code",
            target_id=promo_id,
            metadata_json={"code": code},
        )
    )
    await db.commit()


# -------------------- Remote Config & Security Policy --------------------

@router.get("/settings/remote-config")
async def admin_get_remote_config(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _ = admin
    base = {**DEFAULT_REMOTE_CONFIG, "email_otp_enabled": bool(settings.EMAIL_OTP_ENABLED)}
    row = await db.get(AppSetting, "remote_config")
    if row and isinstance(row.value_json, dict):
        return {**base, **row.value_json}
    return base


@router.put("/settings/remote-config")
async def admin_update_remote_config(
    body: AdminRemoteConfigUpdate,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin, "operations")
    payload = body.model_dump()
    row = await db.get(AppSetting, "remote_config")
    if row:
        row.value_json = payload
    else:
        db.add(AppSetting(key="remote_config", value_json=payload))
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.remote_config_updated",
            target_type="settings",
            target_id="remote_config",
            metadata_json={
                "email_otp_enabled": payload["email_otp_enabled"],
                "maintenance_mode": payload["maintenance_mode"],
                "force_update": payload["force_update"],
            },
        )
    )
    await db.commit()
    return payload


@router.get("/settings/security")
async def admin_get_security_policy(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    _ = admin
    return await get_security_policy(db, settings)


@router.put("/settings/security")
async def admin_update_security_policy(
    body: AdminSecurityPolicyUpdate,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin)  # super_admin only
    if body.allowed_admin_cidrs.strip():
        try:
            parse_cidrs(body.allowed_admin_cidrs)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    payload = {
        **body.model_dump(),
        "enforce_admin_2fa": True,  # Immutable mandatory security invariant
    }
    row = await db.get(AppSetting, "security_policy")
    if row:
        row.value_json = payload
    else:
        db.add(AppSetting(key="security_policy", value_json=payload))
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.security_policy_updated",
            target_type="settings",
            target_id="security_policy",
            metadata_json={
                "play_integrity_enforce": payload["play_integrity_enforce"],
                "admin_session_ttl_minutes": payload["admin_session_ttl_minutes"],
                "rate_limit_login_per_5m": payload["rate_limit_login_per_5m"],
                "block_disposable_emails": payload["block_disposable_emails"],
            },
        )
    )
    await db.commit()
    return payload


# -------------------- Admin Operators (RBAC) --------------------

@router.get("/operators")
async def admin_list_operators(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _require_roles(admin)  # super_admin only
    ops = (await db.scalars(select(AdminUser).order_by(AdminUser.created_at.asc()))).all()
    return [_serialize_admin(op) for op in ops]


@router.post("/operators", status_code=status.HTTP_201_CREATED)
async def admin_create_operator(
    body: AdminOperatorCreateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin)  # super_admin only
    uname = body.username.strip()
    existing = await db.scalar(select(AdminUser).where(AdminUser.username == uname))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Operator username already exists")
    op = AdminUser(
        username=uname,
        email=normalize_email(body.email) if body.email else None,
        role=body.role,
        password_hash=hash_password(body.password),
        totp_enabled=False,
        is_active=True,
    )
    db.add(op)
    await db.flush()
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.operator_created",
            target_type="admin",
            target_id=op.id,
            metadata_json={"username": op.username, "role": op.role},
        )
    )
    await db.commit()
    return _serialize_admin(op)


@router.patch("/operators/{operator_id}")
async def admin_update_operator(
    operator_id: str,
    body: AdminOperatorUpdateRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    _require_roles(admin)  # super_admin only
    op = await db.get(AdminUser, operator_id)
    if not op:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Operator not found")
    if op.id == admin.id and body.is_active is False:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot deactivate your own account")
    if op.id == admin.id and body.role is not None and body.role != "super_admin":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot demote your own super_admin role")

    if body.role is not None:
        op.role = body.role
    if body.is_active is not None:
        op.is_active = body.is_active
    if body.email is not None:
        op.email = normalize_email(body.email)

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.operator_updated",
            target_type="admin",
            target_id=op.id,
            metadata_json={"username": op.username, "role": op.role, "is_active": op.is_active},
        )
    )
    await db.commit()
    return _serialize_admin(op)


# -------------------- Admin Operational Health --------------------

@router.get("/health")
async def admin_health(
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
) -> dict[str, Any]:
    _ = admin
    db_ok = False
    try:
        await db.execute(select(1))
        db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "database": "ok" if db_ok else "error",
        "upstream_circuit": panel_client.circuit_state,
    }
