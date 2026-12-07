from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import desc, select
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
    build_totp_uri,
    generate_totp_secret,
    verify_password,
    verify_totp_code,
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
    Payment,
    Plan,
    RefreshToken,
    Subscription,
    User,
)
from app.schemas.api import (
    AdminBlockUserRequest,
    AdminCategoryRuleRequest,
    AdminConfirmTotpRequest,
    AdminExtendUserRequest,
    AdminLoginRequest,
    AdminPlanUpdateRequest,
    AdminSupportSettingsUpdate,
    AdminTrialSettingsUpdate,
)
from app.services.auth_service import FieldEncryptor, create_access_token
from app.services.normalizer import (
    CategoryRuleSpec,
    RawProbeServer,
    normalize_server_catalog,
)
from app.services.panel_client import PanelClient
from app.services.provisioning import _ensure_panel_slots, get_trial_settings

router = APIRouter(prefix="/admin/api", tags=["admin"])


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
    try:
        await limiter.hit(f"admin_login:{ip}", limit=10, window_seconds=300)
    except RateLimitExceeded as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many login attempts",
            headers={"Retry-After": str(exc.retry_after_seconds)},
        )

    admin = await db.scalar(
        select(AdminUser).where(AdminUser.username == body.username.strip(), AdminUser.is_active.is_(True))
    )
    if not admin or not verify_password(body.password, admin.password_hash):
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
        return {
            "totp_setup_required": True,
            "totp_uri": build_totp_uri(raw_secret, admin.username),
        }

    if not body.totp_code:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="2FA code is required")

    raw_secret = encryptor.decrypt(admin.totp_secret_encrypted or "")
    if not verify_totp_code(raw_secret, body.totp_code):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid 2FA code")

    admin.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.login",
            target_type="admin",
            target_id=admin.id,
            metadata_json={},
        )
    )
    await db.commit()

    token = create_access_token(user_id=admin.id, device_id="admin-web", settings=settings, role="admin")
    return {
        "totp_setup_required": False,
        "access_token": token,
        "token_type": "bearer",
        "expires_in_seconds": settings.JWT_ACCESS_TTL_MINUTES * 60,
    }


@router.post("/auth/totp/confirm")
async def admin_confirm_totp(
    body: AdminConfirmTotpRequest,
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict[str, Any]:
    admin = await db.scalar(
        select(AdminUser).where(AdminUser.username == body.username.strip(), AdminUser.is_active.is_(True))
    )
    if not admin or not verify_password(body.password, admin.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if admin.totp_enabled:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="2FA is already enabled")
    if not admin.totp_secret_encrypted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Start login first to generate 2FA secret")

    encryptor = FieldEncryptor(settings.FIELD_ENCRYPTION_KEY)
    raw_secret = encryptor.decrypt(admin.totp_secret_encrypted)
    if not verify_totp_code(raw_secret, body.totp_code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid 2FA verification code")

    admin.totp_enabled = True
    admin.last_login_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.totp_enabled",
            target_type="admin",
            target_id=admin.id,
            metadata_json={},
        )
    )
    await db.commit()

    token = create_access_token(user_id=admin.id, device_id="admin-web", settings=settings, role="admin")
    return {
        "totp_enabled": True,
        "access_token": token,
        "token_type": "bearer",
        "expires_in_seconds": settings.JWT_ACCESS_TTL_MINUTES * 60,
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

    if sub and sub.expires_at > now:
        sub.expires_at = sub.expires_at + timedelta(days=body.days)
        sub.kind = "paid"
        sub.data_limit_bytes = None
        sub.group_ids = groups
        if body.max_devices:
            sub.max_devices = body.max_devices
    else:
        sub = Subscription(
            user_id=user.id,
            plan_id=None,
            kind="paid",
            status="active",
            max_devices=body.max_devices or 1,
            data_limit_bytes=None,
            group_ids=groups,
            starts_at=now,
            expires_at=now + timedelta(days=body.days),
        )
        db.add(sub)
        await db.flush()

    await _ensure_panel_slots(
        db=db,
        user=user,
        sub=sub,
        bind_device=None,
        panel_client=panel_client,
        settings=settings,
    )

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
    return {"extended": True, "expires_at": sub.expires_at.isoformat(), "max_devices": sub.max_devices}


@router.post("/users/{user_id}/block")
async def admin_block_user(
    user_id: str,
    body: AdminBlockUserRequest,
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
    panel_client: PanelClient = Depends(get_panel_client),
) -> dict[str, Any]:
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
    for acc in accounts:
        target_status = "disabled" if body.blocked else "active"
        acc.status = target_status
        try:
            await panel_client.modify_user(
                username=acc.panel_username,
                data_limit_bytes=acc.data_limit_bytes,
                expire=acc.expires_at,
                group_ids=list(acc.group_ids),
                status=target_status,
            )
        except Exception:
            pass

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.user_blocked" if body.blocked else "admin.user_unblocked",
            target_type="user",
            target_id=user.id,
            metadata_json={"reason": body.reason},
        )
    )
    await db.commit()
    return {"user_id": user.id, "status": user.status}


# -------------------- Orders --------------------

@router.get("/orders")
async def admin_list_orders(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    stmt = select(Order).order_by(desc(Order.created_at)).limit(limit)
    if status_filter:
        stmt = stmt.where(Order.status == status_filter)
    orders = (await db.scalars(stmt)).all()

    out = []
    for o in orders:
        payment = await db.scalar(select(Payment).where(Payment.order_id == o.id))
        out.append(
            {
                "id": o.id,
                "order_code": o.order_code,
                "user_id": o.user_id,
                "plan_id": o.plan_id,
                "amount_toman": o.amount_toman,
                "amount_rial": o.amount_rial,
                "status": o.status,
                "gateway_provider": o.gateway_provider,
                "method": payment.method if payment else None,
                "masked_card": payment.masked_card if payment else None,
                "created_at": o.created_at.isoformat(),
                "paid_at": o.paid_at.isoformat() if o.paid_at else None,
            }
        )
    return out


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
    if body.is_active is not None:
        plan.is_active = body.is_active

    db.add(
        AuditLog(
            actor_type="admin",
            actor_id=admin.id,
            action="admin.plan_updated",
            target_type="plan",
            target_id=plan.id,
            metadata_json={"price_toman": plan.price_toman, "is_active": plan.is_active},
        )
    )
    await db.commit()
    return {"id": plan.id, "price_toman": plan.price_toman, "name_fa": plan.name_fa, "name_en": plan.name_en}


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
    payload = {
        "trial_enabled": body.trial_enabled,
        "trial_days": body.trial_days,
        "trial_data_gb": body.trial_data_gb,
        "trial_group_ids": [1, 6],  # Strictly Global+ (1) and Iran Gateway (6); Gaming (7) paid-only
        "show_no_logs_claim": body.show_no_logs_claim,
    }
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
    limit: int = Query(default=100, ge=1, le=500),
    admin: AdminUser = Depends(get_current_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = admin
    rows = (await db.scalars(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(limit))).all()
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
