from __future__ import annotations

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

# Persia Ping only has three panel groups today: 1 = Global+, 6 = Iran Gateway,
# 7 = Gaming (paid-only). A literal — not a bare int — is what stops an arbitrary
# id such as 99 from being stored and then silently degrading to group 1 at request
# time, which changes what a paying customer can actually reach.
PlanGroupId = Literal[1, 6, 7]
SERVER_GROUP_IDS: tuple[int, ...] = (1, 6, 7)


def normalize_group_ids(values: list[int]) -> list[int]:
    """Reject empty/duplicated group lists and return them in ascending order."""
    if not values:
        raise ValueError("group_ids must contain at least one of 1, 6, 7")
    if len(set(values)) != len(values):
        raise ValueError("group_ids must not contain duplicates")
    return sorted(int(v) for v in values)


class RiskSignalsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_rooted: bool = False
    is_emulator: bool = False
    is_debugger_attached: bool = False
    is_hooking_detected: bool = False


class AttestNonceResponse(BaseModel):
    nonce: str
    expires_in_seconds: int = 300


class GoogleAuthRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id_token: str = Field(min_length=20, max_length=4096)
    device_id: str = Field(min_length=8, max_length=128)
    device_label: str = Field(default="Android Device", min_length=1, max_length=100)
    integrity_token: Optional[str] = Field(default=None, max_length=8192)
    integrity_nonce: Optional[str] = Field(default=None, max_length=128)
    risk_signals: RiskSignalsPayload = Field(default_factory=RiskSignalsPayload)


class EmailOtpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    device_id: str = Field(min_length=8, max_length=128)


class EmailOtpVerifyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    code: str = Field(pattern=r"^\d{6}$")
    device_id: str = Field(min_length=8, max_length=128)
    device_label: str = Field(default="Android Device", min_length=1, max_length=100)
    integrity_token: Optional[str] = Field(default=None, max_length=8192)
    integrity_nonce: Optional[str] = Field(default=None, max_length=128)
    risk_signals: RiskSignalsPayload = Field(default_factory=RiskSignalsPayload)


class RefreshTokenRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: str = Field(min_length=20, max_length=256)
    device_id: str = Field(min_length=8, max_length=128)


class LogoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: Optional[str] = Field(default=None, max_length=256)


class AuthUserSummary(BaseModel):
    id: str
    email: str
    display_name: Optional[str] = None


class AuthTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in_seconds: int
    user: AuthUserSummary


class TrialClaimRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    integrity_token: Optional[str] = Field(default=None, max_length=8192)
    integrity_nonce: Optional[str] = Field(default=None, max_length=128)
    risk_signals: RiskSignalsPayload = Field(default_factory=RiskSignalsPayload)


class CreateOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plan_id: str = Field(min_length=1, max_length=64)
    discount_code: Optional[str] = Field(default=None, min_length=3, max_length=32)
    client_order_id: Optional[str] = Field(default=None, min_length=4, max_length=128)


class OrderResponse(BaseModel):
    id: str
    order_code: str
    plan_id: str
    amount_toman: int
    amount_rial: int
    discount_toman: int = 0
    bonus_days: int = 0
    currency: str
    status: str
    payment_url: Optional[str]
    expires_at: datetime
    paid_at: Optional[datetime]


class BindDeviceResponse(BaseModel):
    bound: bool = True
    device_id: str
    slot_index: int


class PlanResponse(BaseModel):
    id: str
    code: str
    name_fa: str
    name_en: str
    duration_days: int
    max_devices: int
    is_unlimited: bool
    price_toman: int


class DeviceResponse(BaseModel):
    id: str
    device_label: str
    platform: str
    slot_index: Optional[int]
    is_current: bool
    # False for the device making the request: the API refuses to remove the
    # current device, and a 409 on the UI side hides a device slot behind a red dot.
    can_remove: bool = True
    last_seen_at: datetime


class MeResponse(BaseModel):
    user_id: str
    email: str
    subscription: Optional[dict[str, Any]]
    # 'none' | 'pending' | 'provisioned' | 'degraded' — whether the panel side actually
    # finished the entitlement the subscription row describes.
    provisioning_status: str = "none"
    trial_eligible: bool
    devices_used: int
    max_devices: int
    show_no_logs_claim: bool
    support_handle: str
    support_telegram_url: str


class AppConfigResponse(BaseModel):
    email_otp_enabled: bool = False
    play_integrity_enforce: bool = False
    show_no_logs_claim: bool = True
    min_supported_version: str = "1.0.0"
    latest_version: str = "1.0.0"
    force_update: bool = False
    maintenance_mode: bool = False
    maintenance_message: str = ""
    broadcast_banner_enabled: bool = False
    broadcast_banner_fa: str = ""
    broadcast_banner_en: str = ""
    support_handle: str = "@Echclub_Admin"
    support_telegram_url: str = "https://t.me/Echclub_Admin"


# --- Admin Schemas ---

class AdminLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    totp_code: Optional[str] = Field(default=None, pattern=r"^\d{6}$")
    backup_code: Optional[str] = Field(default=None, min_length=8, max_length=24)


class AdminConfirmTotpRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    totp_code: str = Field(pattern=r"^\d{6}$")


class AdminExtendUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    days: int = Field(ge=1, le=365)
    max_devices: Optional[int] = Field(default=None, ge=1, le=5)
    include_gaming: bool = True


class AdminBlockUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    blocked: bool
    reason: str = Field(default="", max_length=255)


class AdminPlanUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name_fa: Optional[str] = Field(default=None, min_length=2, max_length=120)
    name_en: Optional[str] = Field(default=None, min_length=2, max_length=120)
    price_toman: Optional[int] = Field(default=None, ge=1000, le=50_000_000)
    duration_days: Optional[int] = Field(default=None, ge=1, le=365)
    max_devices: Optional[int] = Field(default=None, ge=1, le=5)
    # Same contract as create: an operator must be able to fix a wrong group list
    # without deleting and recreating the plan (which would break existing orders).
    group_ids: Optional[list[PlanGroupId]] = None
    is_active: Optional[bool] = None

    @field_validator("group_ids")
    @classmethod
    def _norm_groups(cls, value: Optional[list[int]]) -> Optional[list[int]]:
        return None if value is None else normalize_group_ids(value)


class AdminTrialSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trial_enabled: bool
    trial_days: int = Field(ge=1, le=30)
    trial_daily_mb: int = Field(ge=100, le=102400)
    post_trial_daily_mb: int = Field(ge=10, le=10240)
    show_no_logs_claim: bool = True


class AdminSupportSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    support_telegram_url: str = Field(
        min_length=12,
        max_length=160,
        pattern=r"^https://(t\.me|telegram\.me)/(\+[A-Za-z0-9_-]{8,48}|[A-Za-z][A-Za-z0-9_]{3,31})$",
    )


class AdminCategoryRuleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category_slug: str = Field(pattern=r"^[a-z0-9_-]{2,32}$")
    name_fa: str = Field(min_length=1, max_length=64)
    name_en: str = Field(min_length=1, max_length=64)
    subtitle_fa: Optional[str] = Field(default=None, max_length=160)
    subtitle_en: Optional[str] = Field(default=None, max_length=160)
    match_type: str = Field(pattern=r"^(group_id|compound_flags|regex)$")
    match_value: str = Field(min_length=1, max_length=256)
    priority: int = Field(default=50, ge=0, le=1000)
    sort_order: int = Field(default=10, ge=1, le=100)
    is_active: bool = True


class AdminCreateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    days: int = Field(default=30, ge=0, le=365)
    max_devices: int = Field(default=1, ge=1, le=5)
    include_gaming: bool = True


class AdminPlanCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(pattern=r"^[a-z0-9_-]{3,64}$")
    name_fa: str = Field(min_length=2, max_length=120)
    name_en: str = Field(min_length=2, max_length=120)
    duration_days: int = Field(default=30, ge=1, le=365)
    max_devices: int = Field(default=1, ge=1, le=5)
    price_toman: int = Field(ge=1000, le=50_000_000)
    # Literal instead of bare int: an unknown group id used to be accepted here and then
    # silently collapse to group 1 at request time, so a typo like [99] quietly changed
    # what a paying customer could reach. Validation now happens at the boundary (422).
    group_ids: list[PlanGroupId] = Field(default_factory=lambda: [1, 6, 7])
    is_active: bool = True

    _norm_groups = field_validator("group_ids")(normalize_group_ids)


class AdminServerNodeCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    country_code: str = Field(pattern=r"^[A-Za-z]{2,4}$")
    country_en: str = Field(min_length=2, max_length=64)
    city_en: str = Field(min_length=2, max_length=64)
    group_id: int = Field(default=1)
    protocol: str = Field(default="VLESS Reality", min_length=2, max_length=32)
    host: str = Field(min_length=3, max_length=255)
    ping_ms: int = Field(default=40, ge=1, le=2000)
    max_tunnels: int = Field(default=800, ge=10, le=50000)


class AdminServerNodeUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Optional[str] = Field(default=None, pattern=r"^(online|maintenance|degraded)$")
    ping_ms: Optional[int] = Field(default=None, ge=1, le=2000)
    load_pct: Optional[int] = Field(default=None, ge=0, le=100)
    active_tunnels: Optional[int] = Field(default=None, ge=0, le=50000)
    max_tunnels: Optional[int] = Field(default=None, ge=10, le=50000)


class AdminPromoCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(pattern=r"^[A-Za-z0-9_-]{3,32}$")
    kind: str = Field(pattern=r"^(percent|bonus_days)$")
    value: int = Field(ge=1, le=90)
    max_uses: int = Field(default=200, ge=1, le=1_000_000)
    expires_at: Optional[datetime] = None
    is_active: bool = True


class AdminPromoUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_active: Optional[bool] = None
    max_uses: Optional[int] = Field(default=None, ge=1, le=1_000_000)
    expires_at: Optional[datetime] = None


class AdminRemoteConfigUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email_otp_enabled: bool = False
    min_supported_version: str = Field(min_length=3, max_length=24)
    latest_version: str = Field(min_length=3, max_length=24)
    force_update: bool = False
    maintenance_mode: bool = False
    maintenance_message: str = Field(default="", max_length=300)
    broadcast_banner_enabled: bool = False
    broadcast_banner_fa: str = Field(default="", max_length=300)
    broadcast_banner_en: str = Field(default="", max_length=300)


class AdminSecurityPolicyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    play_integrity_enforce: bool = False
    admin_session_ttl_minutes: int = Field(default=30, ge=5, le=240)
    rate_limit_login_per_5m: int = Field(default=10, ge=3, le=100)
    block_disposable_emails: bool = True
    allowed_admin_cidrs: str = Field(default="", max_length=500)


class AdminOperatorCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(pattern=r"^[a-zA-Z0-9._-]{3,64}$")
    email: Optional[EmailStr] = None
    role: str = Field(default="support", pattern=r"^(super_admin|operations|finance|support)$")
    password: str = Field(min_length=10, max_length=128)


class AdminOperatorUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Optional[str] = Field(default=None, pattern=r"^(super_admin|operations|finance|support)$")
    is_active: Optional[bool] = None
    email: Optional[EmailStr] = None


class AdminUpdateUserSubscriptionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_devices: Optional[int] = Field(default=None, ge=1, le=5)
    include_gaming: Optional[bool] = None


class AdminManualOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: str = Field(min_length=1, max_length=64)
    plan_id: str = Field(min_length=1, max_length=64)
    method: str = Field(default="card_to_card", pattern=r"^(card_to_card|bank_transfer|manual|cash)$")
    note: str = Field(default="", max_length=200)


class AdminMarkOrderPaidRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    method: str = Field(default="manual_verify", min_length=2, max_length=40)
    note: str = Field(default="", max_length=200)

