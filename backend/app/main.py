from __future__ import annotations

import asyncio
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone, time as datetime_time
from zoneinfo import ZoneInfo
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import or_, select
from redis.asyncio import Redis

from app.api.admin.routes import router as admin_router
from app.api.v1.routes import router as v1_router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging, request_id_ctx
from app.core.rate_limit import RateLimitBackendUnavailable, RateLimiter
from app.db.seed import seed_initial_data
from app.db.session import AsyncSessionLocal, get_db
from sqlalchemy.ext.asyncio import AsyncSession
from app.models import AppSetting, AuditLog, Order, PanelAccount, Subscription
from app.services.auth_service import PlayIntegrityVerifier
from app.services.panel_client import PanelClient
from app.services.guard_panel_client import GuardPanelClient
from app.services.payment_provider import PaymentProvider, Tetra98PaymentProvider
from app.services.provisioning import fulfill_paid_order_idempotently
from app.services.tetra98_crypto import validate_tetra98_settlement
from app.services.panel_sync import process_panel_sync_jobs
from app.services.provisioning import (
    expire_stale_subscriptions,
    purge_expired_email_codes,
    retry_failed_panel_revocations,
    retry_paid_order_provisioning,
    retry_unprovisioned_trial_slots,
)

logger = logging.getLogger(__name__)

# Reconciliation policy: expired/pending orders are re-checked against the gateway
# on a bounded schedule. After the final failure the order is marked terminal and
# is never scanned again, so abandoned rows cannot starve later webhooks or
# burn gateway-call budget on stale orders.
_RECONCILE_MAX_ATTEMPTS = 6
_RECONCILE_BACKOFF_MINUTES = (5, 15, 30, 60, 120, 240)

_REQUEST_ID_SAFE_RE = re.compile(r"^[A-Za-z0-9._\-]{4,64}$")


async def _probe_refresh_loop(panel_client: PanelClient, interval_seconds: int) -> None:
    while True:
        try:
            await panel_client.refresh_probe_catalog()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Background probe refresh encountered %s", type(exc).__name__)
        await asyncio.sleep(max(60, interval_seconds))


def _schedule_or_terminate_reconcile(order: Order) -> bool:
    """Count one failed reconciliation attempt and either schedule the next one
    (backoff) or mark the order terminal so it is never scanned again.

    Returns True when the order was marked terminal, False when it was merely
    rescheduled. Callers are responsible for emitting the audit entry.
    """
    order.reconcile_attempts = int(order.reconcile_attempts or 0) + 1
    if order.reconcile_attempts >= _RECONCILE_MAX_ATTEMPTS:
        order.reconcile_terminal = True
        order.reconcile_next_at = None
        return True
    backoff_index = min(order.reconcile_attempts - 1, len(_RECONCILE_BACKOFF_MINUTES) - 1)
    backoff_minutes = _RECONCILE_BACKOFF_MINUTES[backoff_index]
    order.reconcile_next_at = datetime.now(timezone.utc) + timedelta(minutes=backoff_minutes)
    return False



async def _reconcile_paid_orders_loop(
    payment_provider: PaymentProvider,
    panel_client: PanelClient,
    settings: Settings,
    interval_seconds: int = 120,
) -> None:
    """Recheck locally pending/expired orders against the gateway to recover lost webhooks."""
    while True:
        try:
            async with AsyncSessionLocal() as session:
                now = datetime.now(timezone.utc)
                orders = list((await session.scalars(
                    select(Order)
                    .where(
                        Order.reconcile_terminal.is_(False),
                        or_(
                            Order.reconcile_next_at.is_(None),
                            Order.reconcile_next_at <= now,
                        ),
                        or_(
                            ((Order.status == "expired") & Order.gateway_token.is_not(None)),
                            ((Order.status == "pending") & Order.gateway_token.is_not(None)
                             & (Order.created_at <= now - timedelta(minutes=5))),
                            ((Order.status == "paid") & (Order.provisioning_status == "pending")),
                            # Durable intent that never reached the gateway: once its
                            # provisional expiry passes it is stale — expire it.
                            ((Order.status == "pending") & Order.gateway_token.is_(None)
                             & (Order.expires_at <= now)),
                        ),
                    )
                    .order_by(Order.updated_at.asc())
                    .limit(25)
                )).all())
                for order in orders:
                    order_id, order_code, order_status = order.id, order.order_code, order.status
                    try:
                        if not order.gateway_token:
                            # Expire the stale intent; no gateway payment exists to verify.
                            order.status = "expired"
                            order.updated_at = datetime.now(timezone.utc)
                            await session.commit()
                            logger.info("Expired stale durable intent order=%s", order_code)
                            continue
                        if order_status == "paid":
                            await retry_paid_order_provisioning(
                                db=session, order_id=order_id,
                                panel_client=panel_client, settings=settings,
                            )
                            # Provisioning retry is bounded by the lifecycle sweep; it is
                            # not part of this gateway reconciliation budget.
                            checked = await session.get(Order, order_id)
                            if checked is not None:
                                checked.updated_at = datetime.now(timezone.utc)
                                await session.commit()
                            continue

                        payload = await payment_provider.verify_payment(str(order.gateway_token))
                        valid, _reason = validate_tetra98_settlement(
                            payload=payload,
                            expected_order_code=order_code,
                            expected_amount_rial=order.amount_rial,
                            allow_sandbox=settings.TETRA98_SANDBOX,
                        )
                        checked = await session.get(Order, order_id)
                        if checked is None:
                            continue
                        if valid:
                            # Settled: reset the budget and fulfil.
                            checked.reconcile_attempts = 0
                            checked.reconcile_next_at = None
                            checked.reconcile_terminal = False
                            await fulfill_paid_order_idempotently(
                                db=session, order=checked, gateway_ref=str(checked.gateway_token),
                                gateway_payload=payload, webhook_event_id=None,
                                panel_client=panel_client, settings=settings,
                            )
                        else:
                            terminal = _schedule_or_terminate_reconcile(checked)
                            if terminal:
                                session.add(AuditLog(
                                    actor_type="system",
                                    actor_id="reconcile_paid_orders",
                                    action="order.reconcile_terminal",
                                    target_type="order",
                                    target_id=checked.id,
                                    metadata_json={"order_code": checked.order_code, "reason": "invalid_settlement", "attempts": checked.reconcile_attempts},
                                ))
                                logger.warning("Order reconciliation marked order=%s terminal", order_code)
                            else:
                                logger.info("Order reconciliation kept order=%s pending validation", order_code)
                        checked.updated_at = datetime.now(timezone.utc)
                        await session.commit()
                    except asyncio.CancelledError:
                        raise
                    except Exception as exc:
                        await session.rollback()
                        checked = await session.get(Order, order_id)
                        if checked is not None:
                            terminal = _schedule_or_terminate_reconcile(checked)
                            if terminal:
                                session.add(AuditLog(
                                    actor_type="system",
                                    actor_id="reconcile_paid_orders",
                                    action="order.reconcile_terminal",
                                    target_type="order",
                                    target_id=checked.id,
                                    metadata_json={"order_code": checked.order_code, "reason": type(exc).__name__, "attempts": checked.reconcile_attempts},
                                ))
                            checked.updated_at = datetime.now(timezone.utc)
                            await session.commit()
                        logger.warning("Order reconciliation deferred for order=%s (%s)", order_code, type(exc).__name__)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Order reconciliation sweep failed (%s)", type(exc).__name__)
        await asyncio.sleep(max(60, interval_seconds))


async def _lifecycle_sweep_loop(
    panel_client: PanelClient,
    settings: Settings,
    interval_seconds: int = 300,
) -> None:
    while True:
        try:
            async with AsyncSessionLocal() as session:
                expired = await expire_stale_subscriptions(
                    db=session,
                    panel_client=panel_client,
                    settings=settings,
                )
                retried = await retry_failed_panel_revocations(db=session, panel_client=panel_client)
                trial_slots = await retry_unprovisioned_trial_slots(
                    db=session, panel_client=panel_client, settings=settings
                )
                # The outbox is the durable path: any panel intent whose upstream call
                # failed (or never ran) is replayed here with exponential backoff.
                sync_jobs = await process_panel_sync_jobs(
                    db=session, panel_client=panel_client, settings=settings
                )
                purged_codes = await purge_expired_email_codes(db=session, settings=settings)
                if (
                    expired
                    or retried.get("attempted")
                    or trial_slots
                    or sync_jobs.get("total")
                    or purged_codes
                ):
                    logger.info(
                        "Lifecycle sweep finished: expired=%d revoke_retries=%s trial_slots_recovered=%d "
                        "panel_sync_jobs=%s otp_rows_purged=%d",
                        expired,
                        retried,
                        trial_slots,
                        sync_jobs,
                        purged_codes,
                    )
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Background lifecycle sweep encountered %s", type(exc).__name__)
        await asyncio.sleep(max(60, interval_seconds))


async def _guard_daily_usage_reset_loop(panel_client: Any, redis_client: Optional[Redis]) -> None:
    """Reset Guard daily quotas once at Tehran midnight for trial/free accounts."""
    tz = ZoneInfo("Asia/Tehran")
    while True:
        now_local = datetime.now(tz)
        next_midnight = datetime.combine(
            now_local.date() + timedelta(days=1), datetime_time.min, tzinfo=tz
        )
        await asyncio.sleep(max(1, (next_midnight - now_local).total_seconds()))
        reset_day = datetime.now(tz).date().isoformat()
        redis_key = f"pp:guard:daily-quota-reset:{reset_day}"
        if redis_client is not None:
            try:
                acquired = await redis_client.set(redis_key, "started", ex=172800, nx=True)
                if not acquired:
                    continue
            except Exception as exc:
                logger.error("Guard daily reset lock unavailable (%s); skipping to avoid duplicate quota refill", type(exc).__name__)
                continue
        try:
            async with AsyncSessionLocal() as session:
                usernames = list((await session.scalars(
                    select(PanelAccount.panel_username)
                    .join(Subscription, Subscription.id == PanelAccount.subscription_id)
                    .where(
                        PanelAccount.status == "active",
                        Subscription.status == "active",
                        Subscription.kind.in_(("trial", "free")),
                        Subscription.expires_at > datetime.now(timezone.utc),
                    )
                )).all())
            reset = getattr(panel_client, "reset_users_usage", None)
            if usernames and reset is not None:
                await reset(usernames)
            logger.info("Guard daily quota reset completed for %d trial/free accounts", len(usernames))
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.error("Guard daily quota reset failed (%s); will not retry this day", type(exc).__name__)


async def enforce_maintenance_mode(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> None:
    """Refuse /v1/* requests when maintenance mode is enabled.

    /v1/health and /v1/config bypass this gate so the app can read the flag and
    render the maintenance screen. Admin endpoints remain open so the operator
    can turn maintenance off.

    If the flag is unreadable (row missing / DB unreachable), the request is
    allowed through — the endpoints themselves fail naturally in that case,
    so treating a transient failure as maintenance-on would make the app look
    stuck on the maintenance gate when maintenance is not actually enabled.
    """
    path = request.url.path
    if path in ("/v1/health", "/v1/config"):
        return
    try:
        row = await db.get(AppSetting, "remote_config")
        if row is None or not isinstance(row.value_json, dict):
            return
        if not bool(row.value_json.get("maintenance_mode", False)):
            return
    except Exception:
        return
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "detail": "Service is in maintenance mode",
            "maintenance_mode": True,
        },
        headers={"Retry-After": "30", "X-Maintenance-Mode": "true"},
    )


def create_app(
    *,
    settings_override: Optional[Settings] = None,
    panel_client_override: Optional[PanelClient] = None,
    payment_provider_override: Optional[PaymentProvider] = None,
    integrity_verifier_override: Optional[PlayIntegrityVerifier] = None,
    enable_background_tasks: bool = True,
) -> FastAPI:
    settings = settings_override or get_settings()
    settings.validate_startup_secrets()
    configure_logging("INFO" if settings.is_production else "DEBUG")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        redis_client: Optional[Redis] = None
        if enable_background_tasks and settings.REDIS_URL:
            try:
                redis_client = Redis.from_url(settings.REDIS_URL, decode_responses=True)
                await redis_client.ping()
            except Exception as exc:
                if settings.is_production and settings.REQUIRE_REDIS_IN_PRODUCTION:
                    raise RuntimeError(
                        "Redis is unreachable in production while REQUIRE_REDIS_IN_PRODUCTION=true; "
                        "refusing to fall back to per-process in-memory rate limiting."
                    ) from exc
                logger.warning("Redis unavailable at startup; using in-memory fallback")
                redis_client = None
        elif enable_background_tasks and settings.is_production and settings.REQUIRE_REDIS_IN_PRODUCTION:
            raise RuntimeError(
                "REDIS_URL must be configured in production while REQUIRE_REDIS_IN_PRODUCTION=true"
            )

        app.state.redis = redis_client
        app.state.rate_limiter = RateLimiter(redis_client=redis_client)
        if panel_client_override is not None:
            app.state.panel_client = panel_client_override
        elif settings.PANEL_PROVIDER.strip().lower() == "guard":
            app.state.panel_client = GuardPanelClient(settings=settings, redis_client=redis_client)
        else:
            app.state.panel_client = PanelClient(settings=settings, redis_client=redis_client)
        app.state.payment_provider = payment_provider_override or Tetra98PaymentProvider(settings=settings)
        app.state.integrity_verifier = integrity_verifier_override or PlayIntegrityVerifier(settings=settings)

        probe_task: Optional[asyncio.Task] = None
        lifecycle_task: Optional[asyncio.Task] = None
        reconciliation_task: Optional[asyncio.Task] = None
        daily_quota_task: Optional[asyncio.Task] = None
        if enable_background_tasks:
            try:
                async with AsyncSessionLocal() as session:
                    await seed_initial_data(session)
            except Exception as exc:
                logger.warning("Initial DB seed skipped: %s", type(exc).__name__)

            if settings.PANEL_BASE_URL:
                probe_task = asyncio.create_task(
                    _probe_refresh_loop(app.state.panel_client, settings.PANEL_PROBE_REFRESH_SECONDS)
                )
            lifecycle_task = asyncio.create_task(_lifecycle_sweep_loop(app.state.panel_client, settings))
            reconciliation_task = asyncio.create_task(_reconcile_paid_orders_loop(app.state.payment_provider, app.state.panel_client, settings))
            if settings.PANEL_PROVIDER.strip().lower() == "guard":
                daily_quota_task = asyncio.create_task(
                    _guard_daily_usage_reset_loop(app.state.panel_client, redis_client)
                )

        try:
            yield
        finally:
            if probe_task:
                probe_task.cancel()
            if lifecycle_task:
                lifecycle_task.cancel()
            if reconciliation_task:
                reconciliation_task.cancel()
            if daily_quota_task:
                daily_quota_task.cancel()
            if panel_client_override is None:
                await app.state.panel_client.close()
            if payment_provider_override is None and hasattr(app.state.payment_provider, "close"):
                await app.state.payment_provider.close()
            if integrity_verifier_override is None and hasattr(app.state.integrity_verifier, "close"):
                await app.state.integrity_verifier.close()
            if redis_client is not None:
                await redis_client.aclose()

    app = FastAPI(
        title="Persia Ping API",
        version="1.0.0",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = settings

    # Strictly locked CORS (never wildcard '*')
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=False,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "If-None-Match", "X-Request-ID"],
            expose_headers=["X-Request-ID", "ETag"],
        )

    @app.middleware("http")
    async def security_headers_and_request_id_middleware(request: Request, call_next) -> Response:
        incoming_rid = (request.headers.get("x-request-id") or "").strip()
        req_id = incoming_rid if _REQUEST_ID_SAFE_RE.match(incoming_rid) else secrets.token_hex(8)
        request.state.request_id = req_id
        token = request_id_ctx.set(req_id)
        try:
            response = await call_next(request)
        finally:
            request_id_ctx.reset(token)

        response.headers["X-Request-ID"] = req_id
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
        return response

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        req_id = getattr(request.state, "request_id", None) or request_id_ctx.get()
        if isinstance(exc, RateLimitBackendUnavailable):
            logger.error("Rate-limit backend unavailable [request_id=%s]", req_id)
            return JSONResponse(
                status_code=503,
                content={"detail": "Service temporarily unavailable", "request_id": req_id},
                headers={"Retry-After": "5", "X-Request-ID": str(req_id)},
            )
        logger.exception("Unhandled API exception [request_id=%s]", req_id)
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error", "request_id": req_id},
            headers={"X-Request-ID": str(req_id)},
        )

    if settings_override is not None:
        app.dependency_overrides[get_settings] = lambda: settings

    app.include_router(
        v1_router,
        dependencies=[Depends(enforce_maintenance_mode)],
    )
    app.include_router(admin_router)
    return app


app = create_app()
