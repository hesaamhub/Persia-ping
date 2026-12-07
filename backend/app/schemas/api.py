from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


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


class AuthTokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in_seconds: int


class TrialClaimRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    integrity_token: Optional[str] = Field(default=None, max_length=8192)
    integrity_nonce: Optional[str] = Field(default=None, max_length=128)
    risk_signals: RiskSignalsPayload = Field(default_factory=RiskSignalsPayload)


class CreateOrderRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plan_id: str = Field(min_length=1, max_length=64)


class OrderResponse(BaseModel):
    id: str
    order_code: str
    plan_id: str
    amount_toman: int
    amount_rial: int
    currency: str
    status: str
    payment_url: Optional[str]
    expires_at: datetime
    paid_at: Optional[datetime]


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
    last_seen_at: datetime


class MeResponse(BaseModel):
    user_id: str
    email: str
    subscription: Optional[dict[str, Any]]
    trial_eligible: bool
    devices_used: int
    max_devices: int
    show_no_logs_claim: bool
    support_handle: str
    support_telegram_url: str


# --- Admin Schemas ---

class AdminLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    totp_code: Optional[str] = Field(default=None, pattern=r"^\d{6}$")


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
    is_active: Optional[bool] = None


class AdminTrialSettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trial_enabled: bool
    trial_days: int = Field(ge=1, le=30)
    trial_data_gb: int = Field(ge=1, le=100)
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
