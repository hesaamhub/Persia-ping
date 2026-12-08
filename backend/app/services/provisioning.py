from __future__ import annotations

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

# 1 GiB/day for 3 days = 3 GiB trial window, then 100 MiB/day forever
TRIAL_DAYS_DEFAULT = 3
TRIAL_DAILY_MB_DEFAULT = 1024
POST_TRIAL_DAILY_MB_DEFAULT = 100
TRIAL_DATA_LIMIT_BYTES = TRIAL_DAYS_DEFAULT * TRIAL_DAILY_MB_DEFAULT * (1024 ** 2)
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


async def get_trial_settings(db: AsyncSession, settings: Settings) -> dict[str, Any]:
    row = await db.get(AppSetting, "trial")
    if row and isinstance(row.value_json, dict):
        data = dict(row.value_json)
        data.setdefault("trial_days", TRIAL_DAYS_DEFAULT)
        data.setdefault("trial_daily_mb", TRIAL_DAILY_MB_DEFAULT)
        data.setdefault("post_trial_daily_mb", POST_TRIAL_DAILY_MB_DEFAULT)
        data["trial_group_ids"] = validate_trial_group_ids(data.get("trial_group_ids", [1, 6]))
        return data
    return {
        "trial_enabled": True,
        "trial_days": TRIAL_DAYS_DEFAULT,
        "trial_daily_mb": TRIAL_DAILY_MB_DEFAULT,
        "post_trial_daily_mb": POST_TRIAL_DAILY_MB_DEFAULT,
        "trial_data_gb": 3,
        "trial_group_ids": [1, 6],
        "show_no_logs_claim": settings.SHOW_NO_LOGS_CLAIM,
    }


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
        raise ProvisioningError("Free trial has already been claimed for this account or device", status_code=409, code="TRIAL_ALREADY_CLAIMED")

    trial_days = int(trial_cfg.get("trial_days", TRIAL_DAYS_DEFAULT))
    trial_daily_mb = int(trial_cfg.get("trial_daily_mb", TRIAL_DAILY_MB_DEFAULT))
    data_limit_bytes = trial_days * trial_daily_mb * (1024 ** 2)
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
            metadata_json={"days": trial_days, "data_limit_bytes": data_limit_bytes, "group_ids": group_ids},
        )
    )
    await db.commit()
    await db.refresh(sub)
    return sub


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
    # Capture plain scalar ID before any rollback expires ORM instances
    order_id = str(order.id)

    # Lock the order row to serialize concurrent callback + webhook + status-poll callers
    locked_order = await db.scalar(
        select(Order).where(Order.id == order_id).with_for_update()
    )
    if locked_order is None:
        raise ProvisioningError("Order not found", status_code=404)

    # Deduplicate by webhook_event_id if provided
    if webhook_event_id:
        existing_event = await db.scalar(
            select(Payment).where(Payment.webhook_event_id == webhook_event_id)
        )
        if existing_event:
            return False, locked_order

    # Already paid? Return idempotently without extending twice!
    if locked_order.status == "paid":
        return False, locked_order

    # Check unique gateway_ref constraint
    existing_payment = await db.scalar(select(Payment).where(Payment.gateway_ref == gateway_ref))
    if existing_payment and existing_payment.status == "paid":
        return False, locked_order

    plan = await db.get(Plan, locked_order.plan_id)
    user = await db.get(User, locked_order.user_id)
    if not plan or not user:
        raise ProvisioningError("Order references missing plan or user", status_code=404)

    now = datetime.now(timezone.utc)

    # Atomic conditional state transition: only one concurrent caller can win pending -> paid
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

    # Flush Payment BEFORE extending subscription or calling upstream panel_client so unique
    # constraints (`gateway_ref`, `webhook_event_id`) abort duplicates before side effects.
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        refreshed = await db.get(Order, order_id)
        return False, refreshed or locked_order

    # Lock & extend existing active paid subscription or create/upgrade from trial
    active_sub = await db.scalar(
        select(Subscription)
        .where(Subscription.user_id == user.id, Subscription.status == "active")
        .order_by(Subscription.expires_at.desc())
        .with_for_update()
    )

    if active_sub and active_sub.kind == "paid" and active_sub.expires_at > now:
        new_expiry = active_sub.expires_at + timedelta(days=plan.duration_days)
        active_sub.plan_id = plan.id
        active_sub.max_devices = max(active_sub.max_devices, plan.max_devices)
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
            max_devices=plan.max_devices,
            data_limit_bytes=plan.data_limit_bytes,
            group_ids=list(plan.group_ids),
            starts_at=now,
            expires_at=now + timedelta(days=plan.duration_days),
        )
        db.add(sub)
        await db.flush()

    # Bind user's most recently active device if needed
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

    # Revoke all refresh tokens for this device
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

    # Free panel account slot & rotate subscription URL so removed device loses access immediately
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
        except Exception:
            # Non-fatal if panel revoke endpoint is unavailable; slot still detached
            pass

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
    """
    now = datetime.now(timezone.utc)

    # 1. Delete every panel account upstream
    accounts = (
        await db.scalars(
            select(PanelAccount).where(
                PanelAccount.user_id == user.id,
                PanelAccount.status != "deleted",
            )
        )
    ).all()
    for acc in accounts:
        try:
            await panel_client.delete_user(acc.panel_username)
        except Exception:
            pass
        acc.status = "deleted"
        acc.encrypted_sub_url = None
        acc.device_id = None

    # 2. Revoke all refresh tokens & devices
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

    # 3. Expire subscriptions
    subs = (
        await db.scalars(select(Subscription).where(Subscription.user_id == user.id))
    ).all()
    for sub in subs:
        sub.status = "revoked"

    # 4. Purge PII from user record (trial_claims retains only irreversible hashes)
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
            metadata_json={"panel_accounts_deleted": len(accounts)},
        )
    )
    await db.commit()
