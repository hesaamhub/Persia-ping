from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.asyncio import Redis

from app.api.admin.routes import router as admin_router
from app.api.v1.routes import router as v1_router
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.core.rate_limit import RateLimiter
from app.db.seed import seed_initial_data
from app.db.session import AsyncSessionLocal
from app.services.panel_client import PanelClient
from app.services.payment_provider import PaymentProvider, Tetra98PaymentProvider

logger = logging.getLogger(__name__)


async def _probe_refresh_loop(panel_client: PanelClient, interval_seconds: int) -> None:
    while True:
        try:
            await panel_client.refresh_probe_catalog()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Background probe refresh encountered %s", type(exc).__name__)
        await asyncio.sleep(max(60, interval_seconds))


def create_app(
    *,
    settings_override: Optional[Settings] = None,
    panel_client_override: Optional[PanelClient] = None,
    payment_provider_override: Optional[PaymentProvider] = None,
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
            except Exception:
                logger.warning("Redis unavailable at startup; using in-memory fallback")
                redis_client = None

        app.state.redis = redis_client
        app.state.rate_limiter = RateLimiter(redis_client=redis_client)
        app.state.panel_client = panel_client_override or PanelClient(settings=settings, redis_client=redis_client)
        app.state.payment_provider = payment_provider_override or Tetra98PaymentProvider(settings=settings)

        probe_task: Optional[asyncio.Task] = None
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

        try:
            yield
        finally:
            if probe_task:
                probe_task.cancel()
            if panel_client_override is None:
                await app.state.panel_client.close()
            if payment_provider_override is None and hasattr(app.state.payment_provider, "close"):
                await app.state.payment_provider.close()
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
            allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
            allow_headers=["Authorization", "Content-Type", "If-None-Match"],
        )

    @app.middleware("http")
    async def security_headers_middleware(request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Cache-Control", "no-store")
        response.headers.setdefault("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload")
        return response

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        _ = request
        logger.error("Unhandled API exception: %s", type(exc).__name__)
        return JSONResponse(status_code=500, content={"detail": "Internal server error"})

    if settings_override is not None:
        app.dependency_overrides[get_settings] = lambda: settings

    app.include_router(v1_router)
    app.include_router(admin_router)
    return app


app = create_app()
