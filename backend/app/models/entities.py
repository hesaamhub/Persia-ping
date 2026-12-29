from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    TypeDecorator,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class TZDateTime(TypeDecorator):
    """Stores timezone-aware UTC timestamps in PostgreSQL and ensures UTC tzinfo on SQLite."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: Optional[datetime], dialect: Any) -> Optional[datetime]:
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    def process_result_value(self, value: Optional[datetime], dialect: Any) -> Optional[datetime]:
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True, nullable=False)
    email_verified: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    google_sub: Mapped[Optional[str]] = mapped_column(String(255), unique=True, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="active", nullable=False)  # active, blocked, deleted
    risk_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)

    devices: Mapped[list["Device"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    subscriptions: Mapped[list["Subscription"]] = relationship(back_populates="user", cascade="all, delete-orphan")
    panel_accounts: Mapped[list["PanelAccount"]] = relationship(back_populates="user", cascade="all, delete-orphan")


class Device(Base):
    __tablename__ = "devices"
    __table_args__ = (
        UniqueConstraint("user_id", "device_id_hash", name="uq_devices_user_device_hash"),
        Index("ix_devices_device_id_hash", "device_id_hash"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    device_id_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    device_label: Mapped[str] = mapped_column(String(120), default="Android Device", nullable=False)
    platform: Mapped[str] = mapped_column(String(24), default="android", nullable=False)
    last_integrity_verdict: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    risk_signals: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    slot_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    slot_bound_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    last_slot_unbound_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    is_revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    last_seen_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="devices")


class Plan(Base):
    __tablename__ = "plans"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    name_fa: Mapped[str] = mapped_column(String(120), nullable=False)
    name_en: Mapped[str] = mapped_column(String(120), nullable=False)
    duration_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    max_devices: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    data_limit_bytes: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)  # None = unlimited
    group_ids: Mapped[list[int]] = mapped_column(JSON, default=lambda: [1, 6, 7], nullable=False)
    price_toman: Mapped[int] = mapped_column(BigInteger, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)


class Subscription(Base):
    __tablename__ = "subscriptions"
    __table_args__ = (
        Index("ix_subscriptions_status_expires_at", "status", "expires_at"),
        CheckConstraint("kind IN ('trial', 'free', 'paid')", name="ck_subscriptions_kind"),
        CheckConstraint("status IN ('active', 'expired', 'revoked')", name="ck_subscriptions_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plan_id: Mapped[Optional[str]] = mapped_column(ForeignKey("plans.id", ondelete="SET NULL"), nullable=True)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # trial | free | paid
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False)  # active | expired | revoked
    max_devices: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    data_limit_bytes: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    group_ids: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    starts_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="subscriptions")


class PanelAccount(Base):
    __tablename__ = "panel_accounts"
    __table_args__ = (
        UniqueConstraint("user_id", "slot_index", name="uq_panel_accounts_user_slot"),
        Index("ix_panel_accounts_revoke_retry", "needs_revoke_retry", "revoke_retry_after"),
        CheckConstraint(
            "status IN ('active', 'pending', 'disabled', 'deleted')",
            name="ck_panel_accounts_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    subscription_id: Mapped[Optional[str]] = mapped_column(ForeignKey("subscriptions.id", ondelete="SET NULL"), nullable=True)
    device_id: Mapped[Optional[str]] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"), nullable=True, index=True)
    slot_index: Mapped[int] = mapped_column(Integer, nullable=False)
    panel_username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)  # random pp_xxxxxxxx
    encrypted_sub_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    group_ids: Mapped[list[int]] = mapped_column(JSON, nullable=False)
    data_limit_bytes: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime(), nullable=False)
    last_rebound_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    # Monotonic intent counter for this slot. Every entitlement change (block, unblock,
    # plan update, device removal) bumps it so an in-flight or stale panel operation from
    # a previous generation can never be applied on top of the newer one, and so a retry
    # job can be marked "superseded" instead of merely having its flag cleared.
    generation: Mapped[int] = mapped_column(Integer, default=1, nullable=False, server_default="1")
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False)  # active | pending | disabled | deleted
    needs_revoke_retry: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    revoke_retry_operation: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)
    revoke_retry_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    revoke_retry_after: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)

    user: Mapped["User"] = relationship(back_populates="panel_accounts")


class PanelSyncJob(Base):
    """Durable outbox row describing one intended panel-side operation.

    Every entitlement change is recorded here *inside the same database transaction*
    as the local mutation, before any upstream panel call is attempted. That makes an
    "unknown" upstream outcome (timeout, 5xx, circuit breaker open) recoverable instead
    of silently reporting success, and gives retries a stable identity:

    ``dedup_key = subscription_id:slot_index:operation:generation``

    A newer generation supersedes older pending jobs for the same slot, so an in-flight
    provision can never resurrect a slot that has since been blocked or removed.
    """

    __tablename__ = "panel_sync_jobs"
    __table_args__ = (
        UniqueConstraint("dedup_key", name="uq_panel_sync_jobs_dedup_key"),
        Index("ix_panel_sync_jobs_due", "status", "next_attempt_at"),
        Index("ix_panel_sync_jobs_slot", "user_id", "slot_index"),
        CheckConstraint(
            "operation IN ('provision', 'revoke', 'delete', 'reset_usage')",
            name="ck_panel_sync_jobs_operation",
        ),
        CheckConstraint(
            "status IN ('pending', 'succeeded', 'failed', 'superseded')",
            name="ck_panel_sync_jobs_status",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    subscription_id: Mapped[Optional[str]] = mapped_column(ForeignKey("subscriptions.id", ondelete="SET NULL"), nullable=True)
    panel_account_id: Mapped[Optional[str]] = mapped_column(ForeignKey("panel_accounts.id", ondelete="SET NULL"), nullable=True)
    slot_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    panel_username: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    operation: Mapped[str] = mapped_column(String(16), nullable=False)
    generation: Mapped[int] = mapped_column(Integer, default=1, nullable=False, server_default="1")
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    # JSON payload of intent (group_ids, data_limit_bytes, expires_at, reset_daily, ...).
    payload: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    dedup_key: Mapped[str] = mapped_column(String(160), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, default=12, nullable=False)
    next_attempt_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    last_error: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)
    completed_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)


class Order(Base):
    __tablename__ = "orders"
    __table_args__ = (
        UniqueConstraint("user_id", "idempotency_key", name="uq_orders_user_idempotency_key"),
        CheckConstraint("status IN ('pending', 'paid', 'expired', 'failed', 'cancelled')", name="ck_orders_status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plan_id: Mapped[str] = mapped_column(ForeignKey("plans.id", ondelete="RESTRICT"), nullable=False)
    idempotency_key: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    amount_toman: Mapped[int] = mapped_column(BigInteger, nullable=False)
    amount_rial: Mapped[int] = mapped_column(BigInteger, nullable=False)
    promo_code_id: Mapped[Optional[str]] = mapped_column(ForeignKey("promo_codes.id", ondelete="SET NULL"), nullable=True)
    discount_toman: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    bonus_days: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    currency: Mapped[str] = mapped_column(String(8), default="IRR", nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="pending", nullable=False)  # pending | paid | expired | failed | cancelled
    provisioning_status: Mapped[str] = mapped_column(String(16), default="complete", nullable=False)  # pending | complete
    gateway_provider: Mapped[str] = mapped_column(String(32), default="tetra98", nullable=False)
    gateway_token: Mapped[Optional[str]] = mapped_column(String(128), unique=True, nullable=True)
    payment_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime(), nullable=False)
    paid_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)
    # Reconciliation lifecycle. Pending/expired orders are re-checked against the
    # gateway; after `reconcile_attempts` failures with no valid settlement the
    # order is marked terminal and is never scanned again, preventing unbounded
    # gateway traffic from stale orders.
    reconcile_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False, server_default="0")
    reconcile_next_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    reconcile_terminal: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, server_default="false")


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    gateway_provider: Mapped[str] = mapped_column(String(32), default="tetra98", nullable=False)
    gateway_ref: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)  # Tetra98 token (unique constraint!)
    webhook_event_id: Mapped[Optional[str]] = mapped_column(String(128), unique=True, nullable=True)
    amount_rial: Mapped[int] = mapped_column(BigInteger, nullable=False)
    payable_amount_rial: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    received_amount_rial: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    net_amount_rial: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    fee_total_rial: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    method: Mapped[Optional[str]] = mapped_column(String(24), nullable=True)  # online | card
    masked_card: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False)  # created | pending | paid | underpaid | expired | failed
    is_sandbox: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    verified_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)


class TrialClaim(Base):
    __tablename__ = "trial_claims"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    device_id_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    user_id: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    claimed_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)


class EmailCode(Base):
    __tablename__ = "email_codes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    # Identity is looked up by keyed hash, never by the address itself, so a verification
    # code row cannot be used to confirm whether an address ever registered here.
    email: Mapped[Optional[str]] = mapped_column(String(254), index=True, nullable=True)
    email_hash: Mapped[Optional[str]] = mapped_column(String(64), index=True, nullable=True)
    code_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    device_id_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    ip_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime(), nullable=False)
    consumed_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), nullable=False, index=True)
    family_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime(), nullable=False)
    rotated_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)


class CategoryRule(Base):
    __tablename__ = "category_rules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    category_slug: Mapped[str] = mapped_column(String(32), index=True, nullable=False)  # all, disruption, gaming, iran, streaming
    name_fa: Mapped[str] = mapped_column(String(64), nullable=False)
    name_en: Mapped[str] = mapped_column(String(64), nullable=False)
    subtitle_fa: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    subtitle_en: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    match_type: Mapped[str] = mapped_column(String(24), nullable=False)  # group_id | compound_flags | regex
    match_value: Mapped[str] = mapped_column(String(256), nullable=False)
    priority: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)


class AppSetting(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)


class AdminUser(Base):
    __tablename__ = "admin_users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(254), nullable=True)
    role: Mapped[str] = mapped_column(String(24), default="super_admin", nullable=False)  # super_admin | operations | finance | support
    password_hash: Mapped[str] = mapped_column(String(256), nullable=False)
    totp_secret_encrypted: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    totp_last_step: Mapped[Optional[int]] = mapped_column(BigInteger, nullable=True)
    backup_codes_hashes: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    # Bumped whenever credentials or 2FA state change, so a password/2FA reset invalidates
    # every access token that was minted before it. Checked on each authenticated admin call.
    session_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False, server_default="1")
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)


class PromoCode(Base):
    __tablename__ = "promo_codes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    code: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(20), nullable=False)  # percent | bonus_days
    value: Mapped[int] = mapped_column(Integer, nullable=False)
    max_uses: Mapped[int] = mapped_column(Integer, default=100, nullable=False)
    used_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(TZDateTime(), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)


class PromoRedemption(Base):
    __tablename__ = "promo_redemptions"
    __table_args__ = (
        UniqueConstraint("promo_code_id", "user_id", name="uq_promo_redemptions_promo_user"),
        UniqueConstraint("order_id", name="uq_promo_redemptions_order"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    promo_code_id: Mapped[str] = mapped_column(ForeignKey("promo_codes.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), nullable=False)
    redeemed_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)


class ServerNode(Base):
    __tablename__ = "server_nodes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    country_code: Mapped[str] = mapped_column(String(8), nullable=False)
    country_en: Mapped[str] = mapped_column(String(64), nullable=False)
    city_en: Mapped[str] = mapped_column(String(64), nullable=False)
    group_id: Mapped[int] = mapped_column(Integer, default=1, nullable=False)  # 1 | 6 | 7
    protocol: Mapped[str] = mapped_column(String(32), default="VLESS Reality", nullable=False)
    host: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    ping_ms: Mapped[int] = mapped_column(Integer, default=40, nullable=False)
    load_pct: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    active_tunnels: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_tunnels: Mapped[int] = mapped_column(Integer, default=800, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="online", nullable=False)  # online | maintenance | degraded
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, onupdate=utcnow, nullable=False)


class AuditLog(Base):
    __tablename__ = "audit_log"
    __table_args__ = (
        Index("ix_audit_log_action_created_at", "action", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    actor_type: Mapped[str] = mapped_column(String(16), nullable=False)  # admin | system | user
    actor_id: Mapped[str] = mapped_column(String(64), nullable=False)
    action: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    target_type: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    target_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TZDateTime(), default=utcnow, index=True, nullable=False)
