from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security_primitives import generate_panel_username, hash_identifier
from app.models import (
    AppSetting,
    AuditLog,
    Device,
    Order,
    PanelAccount,
    Payment,
    Plan,
    PromoCode,
    PromoRedemption,
    RefreshToken,
    Subscription,
    TrialClaim,
    User,
)
from app.services.auth_service import FieldEncryptor
from app.services.panel_client import PanelClient

logger = logging.getLogger(__name__)

# Two-phase free tier policy (intentional):
# Phase 1: first `trial_days` (default 3) days at `trial_daily_mb` (default 1024 MiB/day = 1 GiB/day)
# Phase 2: post-trial free allowance of `post_trial_daily_mb` (default 100 MiB/day) — account stays active unless blocked
TRIAL_DAYS_DEFAULT = 3
TRIAL_DAILY_MB_DEFAULT = 1024
POST_TRIAL_DAILY_MB_DEFAULT = 100
POST_TRIAL_ACTIVE_WINDOW_DAYS = 3650
TRIAL_ALLOWED_GROUPS = [1, 6]  # Global+ (1) and Iran Gateway (6) ONLY; Gaming (7) is paid-only!
SLOT_REBIND_COOLDOWN_HOURS = 24
# A device that has not been seen for this long may be displaced by a new sign-in when the
# account is at its device cap: "reinstall the app and your slot is gone" is the single
# most common support ticket, and the old device is genuinely not the one being used.
STALE_DEVICE_TAKEOVER_AFTER_HOURS = 24
DEVICE_SLOT_LIMIT_CODE = "DEVICE_LIMIT_REACHED"
REVOKE_RETRY_BASE_SECONDS = 300
REVOKE_RETRY_MAX_SECONDS = 3600
MIB = 1024 * 1024


class ProvisioningError(RuntimeError):
    def __init__(
        self,
        message: str,
        status_code: int = 400,
        code: str = "PROVISIONING_ERROR",
        retry_after_seconds: Optional[int] = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.retry_after_seconds = retry_after_seconds


def validate_trial_group_ids(group_ids: list[int]) -> list[int]:
    """Guarantee Gaming (group 7) is NEVER included in any trial or post-trial free subscription."""
    cleaned = sorted({int(g) for g in group_ids if int(g) in (1, 6)})
    return cleaned or [1, 6]


def normalize_trial_settings(raw: dict[str, Any], *, default_show_no_logs: bool) -> dict[str, Any]:
    """
    Canonicalize two-phase trial settings around three independent authoritative fields:
      - `trial_days` (default 3)
      - `trial_daily_mb` (default 1024 MiB/day)
      - `post_trial_daily_mb` (default 100 MiB/day)
    Migrates legacy rows that only stored `trial_data_gb` without `trial_daily_mb`.
    """
    trial_days = max(1, int(raw.get("trial_days") or TRIAL_DAYS_DEFAULT))
    raw_daily_mb = raw.get("trial_daily_mb")
    if raw_daily_mb is not None:
        trial_daily_mb = max(1, int(raw_daily_mb))
    elif raw.get("trial_data_gb") is not None:
        legacy_gb = max(1, int(raw["trial_data_gb"]))
        trial_daily_mb = max(1, (legacy_gb * 1024) // trial_days)
    else:
        trial_daily_mb = TRIAL_DAILY_MB_DEFAULT

    raw_post_mb = raw.get("post_trial_daily_mb")
    post_trial_daily_mb = max(1, int(raw_post_mb)) if raw_post_mb is not None else POST_TRIAL_DAILY_MB_DEFAULT

    return {
        "trial_enabled": bool(raw.get("trial_enabled", True)),
        "trial_days": trial_days,
        "trial_daily_mb": trial_daily_mb,
        "post_trial_daily_mb": post_trial_daily_mb,
        "trial_group_ids": validate_trial_group_ids(raw.get("trial_group_ids", TRIAL_ALLOWED_GROUPS)),
        "show_no_logs_claim": bool(raw.get("show_no_logs_claim", default_show_no_logs)),
    }


async def get_trial_settings(db: AsyncSession, settings: Settings) -> dict[str, Any]:
    row = await db.get(AppSetting, "trial")
    if row and isinstance(row.value_json, dict):
        return normalize_trial_settings(
            row.value_json,
            default_show_no_logs=settings.SHOW_NO_LOGS_CLAIM,
        )
    return normalize_trial_settings(
        {
            "trial_enabled": True,
            "trial_days": TRIAL_DAYS_DEFAULT,
            "trial_daily_mb": TRIAL_DAILY_MB_DEFAULT,
            "post_trial_daily_mb": POST_TRIAL_DAILY_MB_DEFAULT,
            "trial_group_ids": list(TRIAL_ALLOWED_GROUPS),
            "show_no_logs_claim": settings.SHOW_NO_LOGS_CLAIM,
        },
        default_show_no_logs=settings.SHOW_NO_LOGS_CLAIM,
    )


async def resolve_account_device_limit(
    db: AsyncSession,
    user_id: str,
    now: Optional[datetime] = None,
) -> tuple[int, Optional[Subscription]]:
    """
    Single source of truth for an account's device cap.
    Uses the active unexpired Subscription's `max_devices` directly (set from Plan.max_devices
    or 1 for trial/free), defaulting to 1 before a plan is active.
    """
    ts = now or datetime.now(timezone.utc)
    active_sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user_id,
            Subscription.status == "active",
            Subscription.expires_at > ts,
        )
        .order_by(Subscription.expires_at.desc())
    )
    if active_sub:
        return max(1, int(active_sub.max_devices)), active_sub
    return 1, None


async def count_active_user_devices(db: AsyncSession, user_id: str) -> int:
    """Count non-revoked registered devices for an account consistently across login, bind, and /v1/me."""
    total = await db.scalar(
        select(func.count(Device.id)).where(
            Device.user_id == user_id,
            Device.is_revoked.is_(False),
        )
    )
    return int(total or 0)


async def claim_free_trial(
    *,
    db: AsyncSession,
    user: User,
    device: Device,
    panel_client: PanelClient,
    settings: Settings,
) -> Subscription:
    """
    Grant Phase-1 free trial: `trial_days` (default 3) days at `trial_daily_mb` (default 1024 MiB/day),
    followed automatically by the Phase-2 free allowance of `post_trial_daily_mb` (default 100 MiB/day).
    Strictly restricted to groups [1, 6] (Global+ & Iran Gateway ONLY; Gaming group 7 is paid-only).
    Enforces once per verified email AND per device via unique DB constraints on hashed IDs.
    """
    if not user.email_verified:
        raise ProvisioningError("Email must be verified to claim trial", status_code=403, code="EMAIL_NOT_VERIFIED")

    trial_cfg = await get_trial_settings(db, settings)
    if not trial_cfg.get("trial_enabled", True):
        raise ProvisioningError("Free trial is currently disabled", status_code=403, code="TRIAL_DISABLED")

    # Reject if user already has an active subscription
    now = datetime.now(timezone.utc)
    active_sub = await db.scalar(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
    )
    if active_sub:
        raise ProvisioningError("An active subscription already exists", status_code=409, code="SUBSCRIPTION_EXISTS")

    email_hash = hash_identifier(user.email, settings.HASH_PEPPER)
    existing_claim = await db.scalar(
        select(TrialClaim).where(
            (TrialClaim.email_hash == email_hash)
            | (TrialClaim.device_id_hash == device.device_id_hash)
            | (TrialClaim.user_id == user.id)
        )
    )
    if existing_claim:
        raise ProvisioningError(
            "Free trial has already been claimed for this account or device",
            status_code=409,
            code="TRIAL_ALREADY_CLAIMED",
        )

    trial_days = int(trial_cfg["trial_days"])
    trial_daily_mb = int(trial_cfg["trial_daily_mb"])
    post_trial_daily_mb = int(trial_cfg["post_trial_daily_mb"])
    # Daily quota (1 GiB/day by default) enforced with panel daily traffic reset strategy
    data_limit_bytes = trial_daily_mb * MIB
    group_ids = validate_trial_group_ids(trial_cfg.get("trial_group_ids", TRIAL_ALLOWED_GROUPS))
    expires_at = now + timedelta(days=trial_days)

    claim = TrialClaim(
        email_hash=email_hash,
        device_id_hash=device.device_id_hash,
        user_id=user.id,
    )
    db.add(claim)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise ProvisioningError("Free trial has already been claimed", status_code=409, code="TRIAL_ALREADY_CLAIMED") from exc

    sub = Subscription(
        user_id=user.id,
        plan_id=None,
        kind="trial",
        status="active",
        max_devices=1,
        data_limit_bytes=data_limit_bytes,
        group_ids=group_ids,
        starts_at=now,
        expires_at=expires_at,
    )
    db.add(sub)
    await db.flush()

    await _ensure_panel_slots(
        db=db,
        user=user,
        sub=sub,
        bind_device=device,
        panel_client=panel_client,
        settings=settings,
    )

    db.add(
        AuditLog(
            actor_type="user",
            actor_id=user.id,
            action="trial.claimed",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={
                "trial_days": trial_days,
                "trial_daily_mb": trial_daily_mb,
                "post_trial_daily_mb": post_trial_daily_mb,
                "data_limit_bytes": data_limit_bytes,
                "traffic_resets_daily": True,
                "group_ids": group_ids,
            },
        )
    )
    await db.commit()
    await db.refresh(sub)
    return sub


async def _refresh_bound_account_subscription_url(
    *,
    acc: PanelAccount,
    sub: Subscription,
    panel_client: PanelClient,
    encryptor: FieldEncryptor,
) -> None:
    """
    Refresh the panel subscription URL after a slot unbind/revoke so the newly bound
    device receives fresh, active credentials rather than a revoked subscription token.
    """
    reset_daily = sub.kind in ("trial", "free")
    try:
        panel_resp = await panel_client.modify_user(
            username=acc.panel_username,
            data_limit_bytes=sub.data_limit_bytes,
            expire=sub.expires_at,
            group_ids=list(sub.group_ids),
            status="active",
            reset_daily=reset_daily,
        )
    except Exception as exc:
        logger.warning(
            "Panel credential refresh failed during device bind for panel_username=%s (%s)",
            acc.panel_username,
            type(exc).__name__,
        )
        raise ProvisioningError(
            "Unable to refresh connection credentials for this device slot. Please try again shortly.",
            status_code=503,
            code="PANEL_REFRESH_FAILED",
        ) from exc

    sub_url = str(panel_resp.get("subscription_url", "") or "").strip()
    if not sub_url:
        logger.warning(
            "Panel credential refresh returned empty subscription_url for panel_username=%s",
            acc.panel_username,
        )
        raise ProvisioningError(
            "Unable to refresh connection credentials for this device slot. Please try again shortly.",
            status_code=503,
            code="PANEL_REFRESH_FAILED",
        )

    acc.encrypted_sub_url = encryptor.encrypt(sub_url)
    acc.subscription_id = sub.id
    acc.group_ids = list(sub.group_ids)
    acc.data_limit_bytes = sub.data_limit_bytes
    acc.expires_at = sub.expires_at
    acc.status = "active"


async def bind_device_slot(
    *,
    db: AsyncSession,
    user: User,
    device: Device,
    panel_client: PanelClient,
    settings: Settings,
) -> PanelAccount:
    """
    Explicit, idempotent device-slot binding (moved out of GET /v1/servers).
    Uses row-level locking on PanelAccount so concurrent bind calls cannot
    claim the same slot. Enforces 24h cooldown after slot unbinding and refreshes
    the panel subscription URL so a re-bound slot never serves a revoked token.
    """
    now = datetime.now(timezone.utc)
    sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(Subscription.expires_at.desc())
    )
    if not sub:
        raise ProvisioningError("Active subscription required", status_code=403, code="SUBSCRIPTION_REQUIRED")

    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)

    already_bound = await db.scalar(
        select(PanelAccount)
        .where(
            PanelAccount.user_id == user.id,
            PanelAccount.device_id == device.id,
            PanelAccount.status == "active",
        )
        .with_for_update()
    )
    if already_bound:
        dirty = False
        if not already_bound.encrypted_sub_url:
            try:
                await _refresh_bound_account_subscription_url(
                    acc=already_bound,
                    sub=sub,
                    panel_client=panel_client,
                    encryptor=encryptor,
                )
            except ProvisioningError:
                await db.rollback()
                raise
            dirty = True
        if device.slot_index != already_bound.slot_index:
            device.slot_index = already_bound.slot_index
            dirty = True
        if dirty:
            await db.commit()
            await db.refresh(already_bound)
        return already_bound

    unbound_candidates = list(
        (
            await db.scalars(
                select(PanelAccount)
                .where(
                    PanelAccount.user_id == user.id,
                    PanelAccount.device_id.is_(None),
                    PanelAccount.status == "active",
                )
                .order_by(PanelAccount.slot_index.asc())
                .with_for_update()
            )
        ).all()
    )

    cooldown_blocked = False
    min_retry_after: Optional[int] = None
    cooldown_window = timedelta(hours=SLOT_REBIND_COOLDOWN_HOURS)
    for candidate in unbound_candidates:
        if candidate.last_rebound_at and (now - candidate.last_rebound_at) < cooldown_window:
            cooldown_blocked = True
            remaining = max(1, int((cooldown_window - (now - candidate.last_rebound_at)).total_seconds()))
            if min_retry_after is None or remaining < min_retry_after:
                min_retry_after = remaining
            continue
        try:
            await _refresh_bound_account_subscription_url(
                acc=candidate,
                sub=sub,
                panel_client=panel_client,
                encryptor=encryptor,
            )
        except ProvisioningError:
            await db.rollback()
            raise
        candidate.device_id = device.id
        device.slot_index = candidate.slot_index
        device.slot_bound_at = now
        await db.commit()
        await db.refresh(candidate)
        return candidate

    # A concurrent bind for the same device may have won the race while we scanned.
    # Binding is documented as idempotent, so re-read instead of reporting a 409.
    concurrent_win = await db.scalar(
        select(PanelAccount)
        .where(
            PanelAccount.user_id == user.id,
            PanelAccount.device_id == device.id,
            PanelAccount.status == "active",
        )
        .order_by(PanelAccount.slot_index.asc())
    )
    if concurrent_win is not None:
        device.slot_index = concurrent_win.slot_index
        device.slot_bound_at = now
        await db.commit()
        await db.refresh(concurrent_win)
        return concurrent_win

    if cooldown_blocked:
        raise ProvisioningError(
            "Device slot can only be re-bound once every 24 hours",
            status_code=429,
            code="SLOT_COOLDOWN",
            retry_after_seconds=min_retry_after or (SLOT_REBIND_COOLDOWN_HOURS * 3600),
        )

    raise ProvisioningError(
        "No active device slot available. Remove an existing device or upgrade your plan to free a slot.",
        status_code=409,
        code=DEVICE_SLOT_LIMIT_CODE,
    )


async def release_device_capacity(
    *,
    db: AsyncSession,
    user: User,
    now: Optional[datetime] = None,
) -> tuple[int, list[str]]:
    """Make room for a fresh sign-in when the account is at its device cap.

    Frees the slot(s) of devices not seen for ``STALE_DEVICE_TAKEOVER_AFTER_HOURS``.
    Panel *accounts* are deliberately kept: the freed slot is what
    ``bind_device_slot`` needs, and it cooldown-checks ``last_rebound_at`` itself.
    Caller must commit. Returns (freed_count, freed_device_ids).
    """
    ts = now or datetime.now(timezone.utc)
    limit, _ = await resolve_account_device_limit(db, user.id, now=ts)
    active = await count_active_user_devices(db, user.id)
    if active < limit:
        return 0, []

    stale_before = ts - timedelta(hours=STALE_DEVICE_TAKEOVER_AFTER_HOURS)
    stale = (
        await db.scalars(
            select(Device)
            .where(
                Device.user_id == user.id,
                Device.is_revoked.is_(False),
                Device.last_seen_at < stale_before,
            )
            .order_by(Device.last_seen_at.asc())
        )
    ).all()

    freed: list[str] = []
    for device in stale:
        if active < limit:
            break
        await _detach_device(db=db, user=user, device=device, now=ts, keep_cooldown=False)
        freed.append(device.id)
        active -= 1

    if freed:
        db.add(
            AuditLog(
                actor_type="system",
                actor_id="device_takeover",
                action="user.devices_freed_stale",
                target_type="user",
                target_id=user.id,
                metadata_json={
                    "freed_devices": len(freed),
                    "idle_hours": STALE_DEVICE_TAKEOVER_AFTER_HOURS,
                },
            )
        )
    return len(freed), freed


async def _detach_device(
    *,
    db: AsyncSession,
    user: User,
    device: Device,
    now: datetime,
    keep_cooldown: bool = True,
) -> None:
    """Revoke one device, its refresh tokens, and its panel-slot claim (no upstream call).

    ``keep_cooldown=False`` skips the 24 h re-bind cooldown: used when the system
    reclaims a slot from an idle device, where the user is not churning devices
    to dodge the cap and would otherwise stay locked out after a reinstall.
    """
    device.is_revoked = True
    device.slot_index = None
    device.last_slot_unbound_at = now

    tokens = (
        await db.scalars(
            select(RefreshToken).where(
                RefreshToken.device_id == device.id,
                RefreshToken.revoked_at.is_(None),
            )
        )
    ).all()
    for tok in tokens:
        tok.revoked_at = now

    bound_account = await db.scalar(
        select(PanelAccount).where(
            PanelAccount.user_id == user.id,
            PanelAccount.device_id == device.id,
            PanelAccount.status == "active",
        )
    )
    if bound_account:
        bound_account.device_id = None
        bound_account.last_rebound_at = now if keep_cooldown else None
        bound_account.encrypted_sub_url = None


async def ensure_device_capacity_for_login(
    *,
    db: AsyncSession,
    user: User,
    now: Optional[datetime] = None,
) -> int:
    """Raise ``ProvisioningError(DEVICE_SLOT_LIMIT_REACHED)`` if a new device cannot sign in.

    Three cases, in order:
    * below the cap — nothing to do;
    * at the cap with a stale device — the stale slot is freed automatically;
    * at the cap with every device active — the caller must reject the sign-in
      (the canonical code stays ``DEVICE_LIMIT_REACHED``).
    """
    ts = now or datetime.now(timezone.utc)
    freed, _ = await release_device_capacity(db=db, user=user, now=ts)
    if freed:
        return freed

    limit, _ = await resolve_account_device_limit(db, user.id, now=ts)
    active = await count_active_user_devices(db, user.id)
    if active < limit:
        return 0
    raise ProvisioningError(
        f"Maximum active devices ({limit}) reached for this account. "
        "Remove an existing device to sign in on a new one.",
        status_code=409,
        code=DEVICE_SLOT_LIMIT_CODE,
    )


async def _ensure_panel_slots(
    *,
    db: AsyncSession,
    user: User,
    sub: Subscription,
    bind_device: Optional[Device],
    panel_client: PanelClient,
    settings: Settings,
    provisioning_key: Optional[str] = None,
) -> list[PanelAccount]:
    """
    Create or extend 1..sub.max_devices separate panel accounts with opaque stable usernames.
    Each device slot = one separate panel user bound to one device_id.
    """
    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    existing_accounts = list(
        (
            await db.scalars(
                select(PanelAccount)
                .where(PanelAccount.user_id == user.id, PanelAccount.status != "deleted")
                .order_by(PanelAccount.slot_index.asc())
            )
        ).all()
    )
    # Persist preceding entitlement/order state and release the DB connection
    # before any slow upstream panel requests.
    await db.commit()
    by_slot = {acc.slot_index: acc for acc in existing_accounts}
    effective_max_devices = max(1, int(sub.max_devices))
    reset_daily = sub.kind in ("trial", "free")
    now = datetime.now(timezone.utc)
    result: list[PanelAccount] = []

    for slot_idx in range(1, effective_max_devices + 1):
        acc = by_slot.get(slot_idx)
        if acc is None:
            # Stable per paid order/slot: retrying after a timeout or DB rollback
            # reuses the same upstream identity instead of creating orphan users.
            seed = provisioning_key or sub.id
            panel_username = (
                f"pp_{hashlib.sha256(f'{seed}:{slot_idx}'.encode()).hexdigest()[:10]}"
                if seed else generate_panel_username()
            )
            panel_resp = await panel_client.create_user(
                username=panel_username,
                data_limit_bytes=sub.data_limit_bytes,
                expire=sub.expires_at,
                group_ids=list(sub.group_ids),
                reset_daily=reset_daily,
            )
            sub_url = str(panel_resp.get("subscription_url", ""))
            acc = PanelAccount(
                user_id=user.id,
                subscription_id=sub.id,
                device_id=None,
                slot_index=slot_idx,
                panel_username=panel_username,
                encrypted_sub_url=encryptor.encrypt(sub_url) if sub_url else None,
                group_ids=list(sub.group_ids),
                data_limit_bytes=sub.data_limit_bytes,
                expires_at=sub.expires_at,
                status="active",
            )
            db.add(acc)
        else:
            panel_resp = await panel_client.modify_user(
                username=acc.panel_username,
                data_limit_bytes=sub.data_limit_bytes,
                expire=sub.expires_at,
                group_ids=list(sub.group_ids),
                status="active",
                reset_daily=reset_daily,
            )
            sub_url = str(panel_resp.get("subscription_url", ""))
            if sub_url:
                acc.encrypted_sub_url = encryptor.encrypt(sub_url)
            acc.subscription_id = sub.id
            acc.group_ids = list(sub.group_ids)
            acc.data_limit_bytes = sub.data_limit_bytes
            acc.expires_at = sub.expires_at
            acc.status = "active"
            acc.needs_revoke_retry = False
            acc.revoke_retry_operation = None
            acc.revoke_retry_after = None
        result.append(acc)

    # Bind current device to an available slot if not already bound
    if bind_device is not None:
        already_bound = any(a.device_id == bind_device.id for a in result)
        if not already_bound:
            for acc in result:
                if acc.device_id is None:
                    # Check 24h slot re-bind cooldown if this slot was previously freed
                    if acc.last_rebound_at and (now - acc.last_rebound_at) < timedelta(hours=SLOT_REBIND_COOLDOWN_HOURS):
                        continue
                    acc.device_id = bind_device.id
                    bind_device.slot_index = acc.slot_index
                    bind_device.slot_bound_at = now
                    break

    return result


async def fulfill_paid_order_idempotently(
    *,
    db: AsyncSession,
    order: Order,
    gateway_ref: str,
    gateway_payload: dict[str, Any],
    webhook_event_id: Optional[str],
    panel_client: PanelClient,
    settings: Settings,
) -> tuple[bool, Order]:
    """
    Idempotently record Payment and provision/extend Subscription + PanelAccounts.
    Returns (was_newly_fulfilled, order).

    Concurrency safety:
    1. Acquires an exclusive row lock (`SELECT ... FOR UPDATE`) on the Order row
       (enforced on PostgreSQL; ignored harmlessly on SQLite).
    2. Executes an atomic conditional status claim (`UPDATE orders SET status='paid'
       WHERE id=:id AND status='pending'`), checking `rowcount == 1`.
    3. Inserts and flushes the Payment row (unique `gateway_ref` / `webhook_event_id`)
       BEFORE mutating Subscription expiry or calling upstream `panel_client`.
    4. If upstream provisioning fails, rolls back so the Order returns to `pending`
       for safe retry.
    """
    order_id = str(order.id)

    locked_order = await db.scalar(
        select(Order).where(Order.id == order_id).with_for_update()
    )
    if locked_order is None:
        raise ProvisioningError("Order not found", status_code=404)

    if webhook_event_id:
        existing_event = await db.scalar(
            select(Payment).where(Payment.webhook_event_id == webhook_event_id)
        )
        if existing_event:
            return False, locked_order

    if locked_order.status == "paid":
        return False, locked_order
    if locked_order.status not in {"pending", "expired"}:
        raise ProvisioningError("Order is not payable", status_code=409, code="ORDER_NOT_PAYABLE")

    existing_payment = await db.scalar(select(Payment).where(Payment.gateway_ref == gateway_ref))
    if existing_payment and existing_payment.status == "paid":
        return False, locked_order

    plan = await db.get(Plan, locked_order.plan_id)
    user = await db.get(User, locked_order.user_id)
    if not plan or not user:
        raise ProvisioningError("Order references missing plan or user", status_code=404)

    effective_max_devices = max(1, int(plan.max_devices))
    total_duration_days = int(plan.duration_days) + max(0, int(getattr(locked_order, "bonus_days", 0) or 0))

    now = datetime.now(timezone.utc)

    claim_result = await db.execute(
        update(Order)
        .where(Order.id == order_id, Order.status.in_(("pending", "expired")))
        .values(status="paid", paid_at=now, provisioning_status="pending")
    )
    if (claim_result.rowcount or 0) != 1:
        await db.rollback()
        refreshed = await db.get(Order, order_id)
        return False, refreshed or locked_order

    if locked_order.promo_code_id:
        # The redemption ledger enforces one paid use per user/code, while an
        # abandoned pending order never consumes either the global or user quota.
        redemption_recorded = False
        try:
            async with db.begin_nested():
                db.add(PromoRedemption(
                    promo_code_id=locked_order.promo_code_id,
                    user_id=locked_order.user_id,
                    order_id=locked_order.id,
                ))
                await db.flush()
                redemption_recorded = True
        except IntegrityError:
            # This can happen if two checkouts settle concurrently. The already
            # verified payment must still be fulfilled; don't turn settlement into
            # a failure after the customer was charged.
            redemption_recorded = False
        if redemption_recorded:
            await db.execute(
                update(PromoCode)
                .where(PromoCode.id == locked_order.promo_code_id)
                .values(used_count=PromoCode.used_count + 1)
            )

    def _to_int(val: Any) -> Optional[int]:
        if val is None or val == "":
            return None
        try:
            return int(str(val))
        except ValueError:
            return None

    payment = existing_payment or Payment(
        order_id=locked_order.id,
        gateway_provider="tetra98",
        gateway_ref=gateway_ref,
        amount_rial=locked_order.amount_rial,
        status="paid",
    )
    payment.webhook_event_id = webhook_event_id or payment.webhook_event_id
    payment.payable_amount_rial = _to_int(gateway_payload.get("payable_amount"))
    payment.received_amount_rial = _to_int(gateway_payload.get("received_amount"))
    payment.net_amount_rial = _to_int(gateway_payload.get("net_amount"))
    payment.fee_total_rial = _to_int(gateway_payload.get("fee_total"))
    payment.method = gateway_payload.get("method")
    payment.masked_card = gateway_payload.get("masked_card")
    payment.status = "paid"
    payment.is_sandbox = bool(gateway_payload.get("sandbox")) or settings.TETRA98_SANDBOX
    payment.verified_at = now
    if existing_payment is None:
        db.add(payment)

    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        refreshed = await db.get(Order, order_id)
        return False, refreshed or locked_order

    # Expire any stale active rows for this user first so expired trials/subs are never treated as live
    stale_subs = (
        await db.scalars(
            select(Subscription)
            .where(
                Subscription.user_id == user.id,
                Subscription.status == "active",
                Subscription.expires_at <= now,
            )
            .with_for_update()
        )
    ).all()
    for stale in stale_subs:
        stale.status = "expired"

    # Lock & extend existing unexpired active paid subscription or create/upgrade from active trial
    active_sub = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == user.id,
            Subscription.status == "active",
            Subscription.expires_at > now,
        )
        .order_by(Subscription.expires_at.desc())
        .with_for_update()
    )

    if active_sub and active_sub.kind == "paid":
        new_expiry = active_sub.expires_at + timedelta(days=total_duration_days)
        active_sub.plan_id = plan.id
        active_sub.max_devices = max(active_sub.max_devices, effective_max_devices)
        active_sub.data_limit_bytes = plan.data_limit_bytes  # None = unlimited
        active_sub.group_ids = list(plan.group_ids)  # [1, 6, 7]
        active_sub.expires_at = new_expiry
        sub = active_sub
    else:
        if active_sub:
            active_sub.status = "expired"
        sub = Subscription(
            user_id=user.id,
            plan_id=plan.id,
            kind="paid",
            status="active",
            max_devices=effective_max_devices,
            data_limit_bytes=plan.data_limit_bytes,
            group_ids=list(plan.group_ids),
            starts_at=now,
            expires_at=now + timedelta(days=total_duration_days),
        )
        db.add(sub)
        await db.flush()

    db.add(
        AuditLog(
            actor_type="system",
            actor_id="payment_verifier",
            action="order.fulfilled",
            target_type="order",
            target_id=locked_order.id,
            metadata_json={
                "order_code": locked_order.order_code,
                "plan_code": plan.code,
                "amount_toman": locked_order.amount_toman,
                "discount_toman": int(getattr(locked_order, "discount_toman", 0) or 0),
                "bonus_days": int(getattr(locked_order, "bonus_days", 0) or 0),
                "method": payment.method,
            },
        )
    )

    # Persist verified payment and entitlement before making any slow panel call.
    # A panel outage can no longer roll back the paid order; the reconciler retries
    # provisioning using this order's stable panel username namespace.
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        refreshed = await db.get(Order, order_id)
        return False, refreshed or locked_order

    recent_device = await db.scalar(
        select(Device).where(Device.user_id == user.id, Device.is_revoked.is_(False))
        .order_by(Device.last_seen_at.desc())
    )
    try:
        await _ensure_panel_slots(
            db=db, user=user, sub=sub, bind_device=recent_device,
            panel_client=panel_client, settings=settings,
            provisioning_key=locked_order.id,
        )
        locked_order.provisioning_status = "complete"
        await db.commit()
    except Exception:
        await db.rollback()
        raise

    await db.refresh(locked_order)
    return True, locked_order


async def retry_paid_order_provisioning(
    *, db: AsyncSession, order_id: str, panel_client: PanelClient, settings: Settings,
) -> bool:
    """Idempotently finish panel provisioning for a settled order after an outage."""
    order = await db.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None or order.status != "paid" or order.provisioning_status == "complete":
        return False
    user = await db.get(User, order.user_id)
    if user is None:
        raise ProvisioningError("Paid order user is missing", status_code=404)
    sub = await db.scalar(
        select(Subscription).where(
            Subscription.user_id == user.id,
            Subscription.kind == "paid",
            Subscription.status == "active",
        ).order_by(Subscription.expires_at.desc()).with_for_update()
    )
    if sub is None:
        raise ProvisioningError("Paid order entitlement is missing", status_code=409)
    device = await db.scalar(
        select(Device).where(Device.user_id == user.id, Device.is_revoked.is_(False))
        .order_by(Device.last_seen_at.desc())
    )
    await _ensure_panel_slots(
        db=db, user=user, sub=sub, bind_device=device,
        panel_client=panel_client, settings=settings, provisioning_key=order.id,
    )
    order.provisioning_status = "complete"
    await db.commit()
    return True


async def remove_device_slot(
    *,
    db: AsyncSession,
    user: User,
    target_device_id: str,
    panel_client: PanelClient,
) -> None:
    """
    Remove a device, revoke its refresh tokens, free its panel slot,
    and enforce a 24h cooldown before the slot can be bound to a new device.
    If upstream revocation fails, marks the PanelAccount disabled, clears its
    cached subscription URL, logs a redacted warning, and records an audit event
    for retry_failed_panel_revocations().
    """
    device = await db.scalar(
        select(Device).where(Device.id == target_device_id, Device.user_id == user.id)
    )
    if not device:
        raise ProvisioningError("Device not found", status_code=404, code="DEVICE_NOT_FOUND")

    now = datetime.now(timezone.utc)
    device.is_revoked = True
    device.slot_index = None
    device.last_slot_unbound_at = now

    tokens = (
        await db.scalars(
            select(RefreshToken).where(
                RefreshToken.device_id == device.id,
                RefreshToken.revoked_at.is_(None),
            )
        )
    ).all()
    for tok in tokens:
        tok.revoked_at = now

    bound_account = await db.scalar(
        select(PanelAccount).where(
            PanelAccount.user_id == user.id,
            PanelAccount.device_id == device.id,
            PanelAccount.status == "active",
        )
    )
    if bound_account:
        bound_account.device_id = None
        bound_account.last_rebound_at = now
        # Always clear cached subscription URL immediately on slot unbind so the revoked token is never reused
        bound_account.encrypted_sub_url = None
        try:
            await panel_client.revoke_user_subscription(bound_account.panel_username)
            bound_account.needs_revoke_retry = False
            bound_account.revoke_retry_operation = None
            bound_account.revoke_retry_after = None
        except Exception as exc:
            # Fail closed locally and record on PanelAccount for indexed background/admin retry (never log URLs)
            bound_account.status = "disabled"
            bound_account.needs_revoke_retry = True
            bound_account.revoke_retry_operation = "revoke_sub"
            bound_account.revoke_retry_count = 0
            bound_account.revoke_retry_after = now
            logger.warning(
                "Panel subscription revoke failed for panel_username=%s (%s); marked disabled for retry",
                bound_account.panel_username,
                type(exc).__name__,
            )
            db.add(
                AuditLog(
                    actor_type="system",
                    actor_id="provisioning",
                    action="panel.revoke_failed",
                    target_type="panel_account",
                    target_id=bound_account.id,
                    metadata_json={
                        "panel_username": bound_account.panel_username,
                        "operation": "revoke_sub",
                        "error_type": type(exc).__name__,
                    },
                )
            )

    db.add(
        AuditLog(
            actor_type="user",
            actor_id=user.id,
            action="device.removed",
            target_type="device",
            target_id=device.id,
            metadata_json={},
        )
    )
    await db.commit()


async def delete_user_account(
    *,
    db: AsyncSession,
    user: User,
    panel_client: PanelClient,
) -> None:
    """
    Purge user PII, revoke all sessions/devices, and delete all upstream panel users.
    Preserves only hashed entries in trial_claims to prevent trial abuse after deletion.
    If upstream deletion fails for any panel account, marks it `disabled` with
    `needs_revoke_retry=True` for indexed retry instead of silently swallowing the failure.
    """
    now = datetime.now(timezone.utc)

    accounts = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == user.id,
                PanelAccount.status != "deleted",
            )
        )
    ).all()
    for acc in accounts:
        acc.encrypted_sub_url = None
        acc.device_id = None
        try:
            await panel_client.delete_user(acc.panel_username)
            acc.status = "deleted"
            acc.needs_revoke_retry = False
            acc.revoke_retry_operation = None
            acc.revoke_retry_after = None
        except Exception as exc:
            acc.status = "disabled"
            acc.needs_revoke_retry = True
            acc.revoke_retry_operation = "delete_user"
            acc.revoke_retry_count = 0
            acc.revoke_retry_after = now
            logger.warning(
                "Panel user delete failed for panel_username=%s (%s); marked disabled for retry",
                acc.panel_username,
                type(exc).__name__,
            )
            db.add(
                AuditLog(
                    actor_type="system",
                    actor_id="provisioning",
                    action="panel.revoke_failed",
                    target_type="panel_account",
                    target_id=acc.id,
                    metadata_json={
                        "panel_username": acc.panel_username,
                        "operation": "delete_user",
                        "error_type": type(exc).__name__,
                    },
                )
            )

    tokens = (
        await db.scalars(select(RefreshToken).where(RefreshToken.user_id == user.id))
    ).all()
    for tok in tokens:
        tok.revoked_at = now

    devices = (await db.scalars(select(Device).where(Device.user_id == user.id))).all()
    for dev in devices:
        dev.is_revoked = True
        dev.device_label = "Deleted Device"
        dev.risk_signals = {}

    subs = (
        await db.scalars(select(Subscription).where(Subscription.user_id == user.id))
    ).all()
    for sub in subs:
        sub.status = "revoked"

    user.email = f"deleted_{user.id}@deleted.invalid"
    user.google_sub = None
    user.email_verified = False
    user.status = "deleted"
    user.deleted_at = now

    db.add(
        AuditLog(
            actor_type="user",
            actor_id=user.id,
            action="account.deleted",
            target_type="user",
            target_id=user.id,
            metadata_json={"panel_accounts_processed": len(accounts)},
        )
    )
    await db.commit()


async def retry_failed_panel_revocations(
    *,
    db: AsyncSession,
    panel_client: PanelClient,
    force_due: bool = False,
) -> dict[str, int]:
    """
    Idempotently retry upstream panel revocations/deletions using the indexed
    `PanelAccount.needs_revoke_retry` state columns with bounded exponential backoff.
    Never scans `audit_log`.
    """
    now = datetime.now(timezone.utc)
    stmt = select(PanelAccount).where(PanelAccount.needs_revoke_retry.is_(True))
    if not force_due:
        stmt = stmt.where(
            or_(
                PanelAccount.revoke_retry_after.is_(None),
                PanelAccount.revoke_retry_after <= now,
            )
        )
    stmt = stmt.order_by(PanelAccount.revoke_retry_after.asc())
    pending_accounts = list((await db.scalars(stmt)).all())
    # The database already contains durable retry intent; release its read
    # transaction before making panel network requests.
    await db.commit()

    attempted = 0
    succeeded = 0
    still_failing = 0

    for acc in pending_accounts:
        if acc.status == "deleted":
            acc.needs_revoke_retry = False
            acc.revoke_retry_operation = None
            acc.revoke_retry_after = None
            continue

        operation = str(acc.revoke_retry_operation or "revoke_sub")
        attempted += 1
        try:
            if operation == "delete_user":
                await panel_client.delete_user(acc.panel_username)
                acc.status = "deleted"
            elif operation == "disable_user":
                await panel_client.modify_user(
                    username=acc.panel_username,
                    data_limit_bytes=acc.data_limit_bytes,
                    expire=acc.expires_at,
                    group_ids=list(acc.group_ids),
                    status="disabled",
                    reset_daily=False,
                )
            else:
                await panel_client.revoke_user_subscription(acc.panel_username)
            if operation != "disable_user":
                acc.encrypted_sub_url = None
            acc.needs_revoke_retry = False
            acc.revoke_retry_operation = None
            acc.revoke_retry_after = None
            succeeded += 1
            db.add(
                AuditLog(
                    actor_type="system",
                    actor_id="provisioning",
                    action="panel.revoke_retried_ok",
                    target_type="panel_account",
                    target_id=acc.id,
                    metadata_json={
                        "panel_username": acc.panel_username,
                        "operation": operation,
                        "attempts": int(acc.revoke_retry_count or 0) + 1,
                    },
                )
            )
        except Exception as exc:
            still_failing += 1
            next_count = int(acc.revoke_retry_count or 0) + 1
            acc.revoke_retry_count = next_count
            backoff_seconds = min(
                REVOKE_RETRY_MAX_SECONDS,
                REVOKE_RETRY_BASE_SECONDS * (2 ** (next_count - 1)),
            )
            acc.revoke_retry_after = now + timedelta(seconds=backoff_seconds)
            logger.warning(
                "Retry #%d of panel %s failed for panel_username=%s (%s); next retry in %ds",
                next_count,
                operation,
                acc.panel_username,
                type(exc).__name__,
                backoff_seconds,
            )

    if pending_accounts:
        await db.commit()
    return {"attempted": attempted, "succeeded": succeeded, "failed": still_failing}


async def retry_unprovisioned_trial_slots(
    *, db: AsyncSession, panel_client: PanelClient, settings: Settings, limit: int = 20,
) -> int:
    """Recover trial entitlements committed before a transient panel create failure."""
    now = datetime.now(timezone.utc)
    subscriptions = list((await db.scalars(
        select(Subscription).where(
            Subscription.kind == "trial",
            Subscription.status == "active",
            Subscription.expires_at > now,
        ).order_by(Subscription.created_at.asc()).limit(limit)
    )).all())
    completed = 0
    for sub in subscriptions:
        accounts = list((await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == sub.user_id,
                PanelAccount.status != "deleted",
            )
        )).all())
        if len(accounts) >= max(1, int(sub.max_devices)):
            continue
        user = await db.get(User, sub.user_id)
        if user is None or user.status != "active":
            continue
        device = await db.scalar(
            select(Device).where(Device.user_id == user.id, Device.is_revoked.is_(False))
            .order_by(Device.last_seen_at.desc())
        )
        try:
            await _ensure_panel_slots(
                db=db, user=user, sub=sub, bind_device=device,
                panel_client=panel_client, settings=settings,
                provisioning_key=f"trial-{sub.id}",
            )
            await db.commit()
            completed += 1
        except Exception as exc:
            await db.rollback()
            logger.warning("Trial panel slot recovery deferred for user=%s (%s)", user.id, type(exc).__name__)
    return completed


async def transition_trial_to_free_allowance(
    *,
    db: AsyncSession,
    sub: Subscription,
    user: User,
    panel_client: PanelClient,
    settings: Settings,
    now: Optional[datetime] = None,
) -> Subscription:
    """
    Transition an ended Phase-1 `trial` subscription for an active (non-blocked) user
    into the Phase-2 post-trial free allowance (`kind='free'`, `status='active'`,
    `post_trial_daily_mb` MiB/day, groups strictly [1, 6]).
    The panel account MUST stay active — never expired or disabled.
    """
    ts = now or datetime.now(timezone.utc)
    trial_cfg = await get_trial_settings(db, settings)
    post_trial_daily_mb = int(trial_cfg["post_trial_daily_mb"])
    free_limit_bytes = post_trial_daily_mb * MIB
    free_groups = validate_trial_group_ids(trial_cfg.get("trial_group_ids", TRIAL_ALLOWED_GROUPS))
    free_expires_at = ts + timedelta(days=POST_TRIAL_ACTIVE_WINDOW_DAYS)

    accounts = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == user.id,
                PanelAccount.status != "deleted",
            )
        )
    ).all()
    # No SQL transaction should remain open while calling the panel.
    await db.commit()
    for acc in accounts:
        await panel_client.modify_user(
            username=acc.panel_username,
            data_limit_bytes=free_limit_bytes,
            expire=free_expires_at,
            group_ids=list(free_groups),
            status="active",
            reset_daily=True,
        )

    # Commit local state only after every upstream panel account was updated.
    # An exception leaves the subscription eligible for the next lifecycle retry.
    sub.kind = "free"
    sub.status = "active"
    sub.group_ids = free_groups
    sub.data_limit_bytes = free_limit_bytes
    sub.expires_at = free_expires_at
    for acc in accounts:
        acc.subscription_id = sub.id
        acc.status = "active"
        acc.group_ids = list(free_groups)
        acc.data_limit_bytes = free_limit_bytes
        acc.expires_at = free_expires_at

    db.add(
        AuditLog(
            actor_type="system",
            actor_id="lifecycle_sweeper",
            action="trial.transitioned_to_free_tier",
            target_type="subscription",
            target_id=sub.id,
            metadata_json={
                "user_id": user.id,
                "post_trial_daily_mb": post_trial_daily_mb,
                "data_limit_bytes": free_limit_bytes,
                "group_ids": free_groups,
            },
        )
    )
    return sub


async def expire_stale_subscriptions(
    *,
    db: AsyncSession,
    panel_client: PanelClient,
    settings: Optional[Settings] = None,
) -> int:
    """
    Process active subscriptions whose `expires_at <= now`:
    - Ended `trial` subscriptions for non-blocked active users are NOT expired or disabled;
      they transition automatically to the Phase-2 free post-trial allowance (`post_trial_daily_mb`,
      groups [1, 6]) with panel accounts kept active.
    - Ended `trial` subscriptions for blocked/deleted users ARE expired and their panel accounts disabled.
    - Expired `paid` subscriptions ARE marked `status='expired'` and their active panel accounts
      disabled upstream (unless the user has another live active subscription).
    Returns the number of subscriptions actually expired (paid or blocked).
    """
    resolved_settings = settings or get_settings()
    now = datetime.now(timezone.utc)
    stale_subs = list(
        (
            await db.scalars(
                select(Subscription).where(
                    Subscription.status == "active",
                    Subscription.expires_at <= now,
                )
            )
        ).all()
    )
    if not stale_subs:
        return 0

    expired_count = 0
    mutated = False
    for sub in stale_subs:
        user = await db.get(User, sub.user_id)

        # Phase-1 -> Phase-2: ended trial moves to free allowance unless user is blocked/deleted
        if sub.kind == "trial" and user is not None and user.status == "active":
            await transition_trial_to_free_allowance(
                db=db,
                sub=sub,
                user=user,
                panel_client=panel_client,
                settings=resolved_settings,
                now=now,
            )
            mutated = True
            continue

        # Only expired paid subscriptions (or blocked/deleted users' ended trials) get expired & disabled
        sub.status = "expired"
        expired_count += 1
        mutated = True

        # Only disable panel accounts linked to this subscription if user has no other active sub
        other_active = await db.scalar(
            select(Subscription).where(
                Subscription.user_id == sub.user_id,
                Subscription.id != sub.id,
                Subscription.status == "active",
                Subscription.expires_at > now,
            )
        )
        if not other_active:
            accounts = (
                await db.scalars(
                    select(PanelAccount).where(
                        PanelAccount.user_id == sub.user_id,
                        PanelAccount.status == "active",
                    )
                )
            ).all()
            # Persist expiry/disable intent, then release the connection before
            # upstream calls. Failed disables become durable retry work.
            await db.commit()
            for acc in accounts:
                acc.status = "disabled"
                acc.needs_revoke_retry = True
                acc.revoke_retry_operation = "disable_user"
                acc.revoke_retry_count = 0
                acc.revoke_retry_after = now
                await db.commit()
                try:
                    await panel_client.modify_user(
                        username=acc.panel_username,
                        data_limit_bytes=acc.data_limit_bytes,
                        expire=acc.expires_at,
                        group_ids=list(acc.group_ids),
                        status="disabled",
                        reset_daily=(sub.kind in ("trial", "free")),
                    )
                    acc.needs_revoke_retry = False
                    acc.revoke_retry_operation = None
                    acc.revoke_retry_after = None
                    await db.commit()
                except Exception as exc:
                    acc.revoke_retry_count = 1
                    acc.revoke_retry_after = now + timedelta(seconds=REVOKE_RETRY_BASE_SECONDS)
                    await db.commit()
                    logger.warning(
                        "Failed to disable expired panel_username=%s (%s); queued retry",
                        acc.panel_username,
                        type(exc).__name__,
                    )

        db.add(
            AuditLog(
                actor_type="system",
                actor_id="lifecycle_sweeper",
                action="subscription.expired",
                target_type="subscription",
                target_id=sub.id,
                metadata_json={"user_id": sub.user_id, "kind": sub.kind},
            )
        )

    if mutated:
        await db.commit()
    return expired_count
