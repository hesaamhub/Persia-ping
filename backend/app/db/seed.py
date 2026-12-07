from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security_primitives import hash_password
from app.models import AdminUser, AppSetting, CategoryRule, Plan

DEFAULT_PLANS = [
    {
        "code": "monthly_unlimited_1",
        "name_fa": "ماهانه نامحدود — ۱ کاربره",
        "name_en": "Monthly Unlimited — 1 User",
        "duration_days": 30,
        "max_devices": 1,
        "data_limit_bytes": None,
        "group_ids": [1, 6, 7],
        "price_toman": 195_000,
        "sort_order": 1,
    },
    {
        "code": "monthly_unlimited_2",
        "name_fa": "ماهانه نامحدود — ۲ کاربره",
        "name_en": "Monthly Unlimited — 2 Users",
        "duration_days": 30,
        "max_devices": 2,
        "data_limit_bytes": None,
        "group_ids": [1, 6, 7],
        "price_toman": 320_000,
        "sort_order": 2,
    },
]

DEFAULT_CATEGORY_RULES = [
    {
        "category_slug": "disruption",
        "name_fa": "اختلال",
        "name_en": "Disruption",
        "subtitle_fa": None,
        "subtitle_en": None,
        "match_type": "compound_flags",
        "match_value": "2",
        "priority": 100,
        "sort_order": 2,
    },
    {
        "category_slug": "gaming",
        "name_fa": "گیمینگ",
        "name_en": "Gaming",
        "subtitle_fa": None,
        "subtitle_en": None,
        "match_type": "group_id",
        "match_value": "7",
        "priority": 90,
        "sort_order": 3,
    },
    {
        "category_slug": "iran",
        "name_fa": "ایران",
        "name_en": "Iran",
        "subtitle_fa": "ویژه ایرانیان خارج از کشور",
        "subtitle_en": "For Iranians abroad",
        "match_type": "group_id",
        "match_value": "6",
        "priority": 95,
        "sort_order": 4,
    },
    {
        "category_slug": "streaming",
        "name_fa": "استریم",
        "name_en": "Streaming",
        "subtitle_fa": None,
        "subtitle_en": None,
        "match_type": "regex",
        "match_value": r"(?i)\b(stream|streaming|netflix|youtube|disney|hulu|prime)\b",
        "priority": 80,
        "sort_order": 5,
    },
]

DEFAULT_TRIAL_SETTINGS = {
    "trial_enabled": True,
    "trial_days": 3,
    "trial_daily_mb": 1024,
    "post_trial_daily_mb": 100,
    "trial_data_gb": 3,
    "trial_group_ids": [1, 6],  # Strictly Global+ (1) and Iran Gateway (6); NEVER Gaming (7)
    "show_no_logs_claim": True,
}


async def seed_initial_data(session: AsyncSession) -> None:
    """Idempotently seed default plans, category rules, trial settings, and optional bootstrap admin."""
    for p in DEFAULT_PLANS:
        existing = await session.scalar(select(Plan).where(Plan.code == p["code"]))
        if not existing:
            session.add(Plan(**p))

    existing_rules = (await session.scalars(select(CategoryRule))).all()
    if not existing_rules:
        for rule in DEFAULT_CATEGORY_RULES:
            session.add(CategoryRule(**rule))

    trial_cfg = await session.get(AppSetting, "trial")
    if not trial_cfg:
        settings = get_settings()
        cfg = dict(DEFAULT_TRIAL_SETTINGS)
        cfg["show_no_logs_claim"] = settings.SHOW_NO_LOGS_CLAIM
        session.add(AppSetting(key="trial", value_json=cfg))

    settings = get_settings()
    if settings.ADMIN_BOOTSTRAP_USERNAME and settings.ADMIN_BOOTSTRAP_PASSWORD:
        admin = await session.scalar(
            select(AdminUser).where(AdminUser.username == settings.ADMIN_BOOTSTRAP_USERNAME)
        )
        if not admin:
            session.add(
                AdminUser(
                    username=settings.ADMIN_BOOTSTRAP_USERNAME,
                    role="super_admin",
                    password_hash=hash_password(settings.ADMIN_BOOTSTRAP_PASSWORD),
                    totp_enabled=False,
                    is_active=True,
                )
            )

    await session.commit()
