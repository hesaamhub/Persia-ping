from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security_primitives import generate_panel_username, hash_identifier
from app.models import (
    AppSetting,
    AuditLog,
    Device,
    Order,
    PanelAccount,
    Payment,
    Plan,
    RefreshToken,
    Subscription,
    TrialClaim,
    User,
)
from app.services.auth_service import FieldEncryptor
from app.services.panel_client import PanelClient
from app.services.security_policy import get_security_policy

logger = logging.getLogger(__name__)

# 1 GiB/day for 3 days = 3 GiB trial window, then 100 MiB/day forever
TRIAL_DAYS_DEFAULT = 3
TRIAL_DATA_GB_DEFAULT = 3
TRIAL_DAILY_MB_DEFAULT = 1024
POST_TRIAL_DAILY_MB_DEFAULT = 100
TRIAL_DATA_LIMIT_BYTES = TRIAL_DATA_GB_DEFAULT * (1024 ** 3)
TRIAL_ALLOWED_GROUPS = [1, 6]  # Global+ (1) and Iran Gateway (6) ONLY; Gaming (7) is paid-only!
SLOT_REBIND_COOLDOWN_HOURS = 24


class ProvisioningError(RuntimeError):
    def __init__(self, message: str, status_code: int = 400, code: str = "PROVISIONING_ERROR") -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code


def validate_trial_group_ids(group_ids: list[int]) -> list[int]:
    """Guarantee Gaming (group 7) is NEVER included in any trial subscription."""
    cleaned = sorted({int(g) for g in group_ids if int(g) in (1, 6)})
    return cleaned or [1, 6]


def normalize_trial_settings(raw: dict[str, Any], *, default_show_no_logs: bool) -> dict[str, Any]:
    """
    Canonicalize trial settings around `trial_days` + `trial_data_gb` as the single
    source of truth, deriving `trial_daily_mb` and backfilling legacy rows.
    """
    trial_days = max(1, int(raw.get("trial_days") or TRIAL_DAYS_DEFAULT))
    raw_gb = raw.get("trial_data_gb")
    if raw_gb is not None:
        trial_data_gb = max(1, int(raw_gb))
    else:
        legacy_daily_mb = int(raw.get("trial_daily_mb") or TRIAL_DAILY_MB_DEFAULT)
        trial_data_gb = max(1, round((trial_days * legacy_daily_mb) / 1024))
    derived_daily_mb = max(1, (trial_data_gb * 1024) // trial_days)
    return {
        "trial_enabled": bool(raw.get("trial_enabled", True)),
        "trial_days": trial_days,
        "trial_data_gb": trial_data_gb,
        "trial_daily_mb": derived_daily_mb,
        "post_trial_daily_mb": int(raw.get("post_trial_daily_mb") or POST_TRIAL_DAILY_MB_DEFAULT),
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
            "trial_data_gb": TRIAL_DATA_GB_DEFAULT,
            "post_trial_daily_mb": POST_TRIAL_DAILY_MB_DEFAULT,
            "trial_group_ids": list(TRIAL_ALLOWED_GROUPS),
            "show_no_logs_claim": settings.SHOW_NO_LOGS_CLAIM,
        },
        default_show_no_logs=settings.SHOW_NO_LOGS_CLAIM,
    )


async def claim_free_trial(
    *,
    db: AsyncSession,
    user: User,
    device: Device,
    panel_client: PanelClient,
    settings: Settings,
) -> Subscription:
    """
    Grant 3-day, 1 GiB/day trial (3 GiB total, then 100 MiB/day free tier) on groups [1, 6]
    (Global+ & Iran Gateway ONLY).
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
            (TrialClaim.email_hash == email_hash) | (TrialClaim.device_id_hash == device.device_id_hash)
        )
    )
    if existing_claim:
        raise ProvisioningError(
            "Free trial has already been claimed for this account or device",
            status_code=409,
            code="TRIAL_ALREADY_CLAIMED",
        )

    trial_days = int(trial_cfg["trial_days"])
    trial_data_gb = int(trial_cfg["trial_data_gb"])
    data_limit_bytes = trial_data_gb * (1024 ** 3)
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
                "days": trial_days,
                "trial_data_gb": trial_data_gb,
                "data_limit_bytes": data_limit_bytes,
                "group_ids": group_ids,
            },
        )
    )
    await db.commit()
    await db.refresh(sub)
    return sub


async def bind_device_slot(
    *,
    db: AsyncSession,
    user: User,
    device: Device,
) -> PanelAccount:
    """
    Explicit, idempotent device-slot binding (moved out of GET /v1/servers).
    Uses row-level locking on PanelAccount so concurrent bind calls cannot
    claim the same slot. Enforces 24h cooldown after slot unbinding.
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
        if device.slot_index != already_bound.slot_index:
            device.slot_index = already_bound.slot_index
            await db.commit()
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
    for candidate in unbound_candidates:
        if candidate.last_rebound_at and (now - candidate.last_rebound_at) < timedelta(hours=SLOT_REBIND_COOLDOWN_HOURS):
            cooldown_blocked = True
            continue
        candidate.device_id = device.id
        device.slot_index = candidate.slot_index
        device.slot_bound_at = now
        await db.commit()
        await db.refresh(candidate)
        return candidate

    if cooldown_blocked:
        raise ProvisioningError(
            "Device slot can only be re-bound once every 24 hours",
            status_code=429,
            code="SLOT_COOLDOWN",
        )

    raise ProvisioningError(
        "No active device slot available. Remove an existing device to free a slot.",
        status_code=409,
        code="NO_SLOT_AVAILABLE",
    )


async def _ensure_panel_slots(
    *,
    db: AsyncSession,
    user: User,
    sub: Subscription,
    bind_device: Optional[Device],
    panel_client: PanelClient,
    settings: Settings,
) -> list[PanelAccount]:
    """
    Create or extend 1..sub.max_devices separate panel accounts (random username pp_xxxxxxxx).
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
    by_slot = {acc.slot_index: acc for acc in existing_accounts}
    now = datetime.now(timezone.utc)
    result: list[PanelAccount] = []

    for slot_idx in range(1, sub.max_devices + 1):
        acc = by_slot.get(slot_idx)
        if acc is None:
            panel_username = generate_panel_username()
            panel_resp = await panel_client.create_user(
                username=panel_username,
                data_limit_bytes=sub.data_limit_bytes,
                expire=sub.expires_at,
                group_ids=list(sub.group_ids),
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
            await db.flush()
        else:
            panel_resp = await panel_client.modify_user(
                username=acc.panel_username,
                data_limit_bytes=sub.data_limit_bytes,
                expire=sub.expires_at,
                group_ids=list(sub.group_ids),
                status="active",
            )
            sub_url = str(panel_resp.get("subscription_url", ""))
            if sub_url:
                acc.encrypted_sub_url = encryptor.encrypt(sub_url)
            acc.subscription_id = sub.id
            acc.group_ids = list(sub.group_ids)
            acc.data_limit_bytes = sub.data_limit_bytes
            acc.expires_at = sub.expires_at
            acc.status = "active"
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

    existing_payment = await db.scalar(select(Payment).where(Payment.gateway_ref == gateway_ref))
    if existing_payment and existing_payment.status == "paid":
        return False, locked_order

    plan = await db.get(Plan, locked_order.plan_id)
    user = await db.get(User, locked_order.user_id)
    if not plan or not user:
        raise ProvisioningError("Order references missing plan or user", status_code=404)

    sec_policy = await get_security_policy(db, settings)
    policy_max_devices = max(1, int(sec_policy.get("max_devices_per_account", 5)))
    effective_max_devices = min(plan.max_devices, policy_max_devices)
    total_duration_days = int(plan.duration_days) + max(0, int(getattr(locked_order, "bonus_days", 0) or 0))

    now = datetime.now(timezone.utc)

    claim_result = await db.execute(
        update(Order)
        .where(Order.id == order_id, Order.status == "pending")
        .values(status="paid", paid_at=now)
    )
    if (claim_result.rowcount or 0) != 1:
        await db.rollback()
        refreshed = await db.get(Order, order_id)
        return False, refreshed or locked_order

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
        active_sub.max_devices = min(policy_max_devices, max(active_sub.max_devices, effective_max_devices))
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

    recent_device = await db.scalar(
        select(Device)
        .where(Device.user_id == user.id, Device.is_revoked.is_(False))
        .order_by(Device.last_seen_at.desc())
    )

    try:
        await _ensure_panel_slots(
            db=db,
            user=user,
            sub=sub,
            bind_device=recent_device,
            panel_client=panel_client,
            settings=settings,
        )
    except Exception:
        await db.rollback()
        raise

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

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        refreshed = await db.get(Order, order_id)
        return False, refreshed or locked_order

    await db.refresh(locked_order)
    return True, locked_order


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
        try:
            await panel_client.revoke_user_subscription(bound_account.panel_username)
        except Exception as exc:
            # Fail closed locally and record for background/admin retry (never log URLs)
            bound_account.status = "disabled"
            bound_account.encrypted_sub_url = None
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
    If upstream deletion fails for any panel account, marks it `disabled` and records
    `panel.revoke_failed` for retry instead of silently swallowing the failure.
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
        except Exception as exc:
            acc.status = "disabled"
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
) -> dict[str, int]:
    """
    Idempotently retry upstream panel revocations/deletions recorded in `panel.revoke_failed`
    for PanelAccounts still marked `disabled`.
    """
    failed_logs = (
        await db.scalars(
            select(AuditLog)
            .where(AuditLog.action == "panel.revoke_failed", AuditLog.target_type == "panel_account")
            .order_by(AuditLog.created_at.desc())
        )
    ).all()
    resolved_logs = (
        await db.scalars(
            select(AuditLog).where(
                AuditLog.action == "panel.revoke_retried_ok",
                AuditLog.target_type == "panel_account",
            )
        )
    ).all()

    latest_resolved_at: dict[str, datetime] = {}
    for r in resolved_logs:
        if r.target_id and (r.target_id not in latest_resolved_at or r.created_at > latest_resolved_at[r.target_id]):
            latest_resolved_at[r.target_id] = r.created_at

    seen_ids: set[str] = set()
    attempted = 0
    succeeded = 0
    still_failing = 0

    for log in failed_logs:
        acc_id = log.target_id
        if not acc_id or acc_id in seen_ids:
            continue
        if acc_id in latest_resolved_at and latest_resolved_at[acc_id] >= log.created_at:
            continue
        seen_ids.add(acc_id)

        acc = await db.get(PanelAccount, acc_id)
        if not acc or acc.status != "disabled":
            continue

        operation = str((log.metadata_json or {}).get("operation", "revoke_sub"))
        attempted += 1
        try:
            if operation == "delete_user":
                await panel_client.delete_user(acc.panel_username)
                acc.status = "deleted"
                acc.encrypted_sub_url = None
            else:
                await panel_client.revoke_user_subscription(acc.panel_username)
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
                    },
                )
            )
        except Exception as exc:
            still_failing += 1
            logger.warning(
                "Retry of panel %s failed for panel_username=%s (%s)",
                operation,
                acc.panel_username,
                type(exc).__name__,
            )

    if attempted > 0:
        await db.commit()
    return {"attempted": attempted, "succeeded": succeeded, "failed": still_failing}


async def expire_stale_subscriptions(
    *,
    db: AsyncSession,
    panel_client: PanelClient,
) -> int:
    """
    Transition active subscriptions whose `expires_at <= now` to `status='expired'`
    and disable their active panel accounts upstream (best-effort) so DB state,
    admin metrics, and upstream panel stay consistent.
    """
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
    for sub in stale_subs:
        sub.status = "expired"
        expired_count += 1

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
            for acc in accounts:
                acc.status = "disabled"
                try:
                    await panel_client.modify_user(
                        username=acc.panel_username,
                        data_limit_bytes=acc.data_limit_bytes,
                        expire=acc.expires_at,
                        group_ids=list(acc.group_ids),
                        status="disabled",
                    )
                except Exception as exc:
                    logger.warning(
                        "Failed to disable expired panel_username=%s (%s)",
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

    await db.commit()
    return expired_count
