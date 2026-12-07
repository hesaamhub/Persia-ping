from __future__ import annotations

from dataclasses import dataclass
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.rate_limit import RateLimiter
from app.db.session import get_db
from app.models import AdminUser, Device, User
from app.services.auth_service import AuthError, decode_access_token
from app.services.panel_client import PanelClient
from app.services.payment_provider import PaymentProvider

bearer_scheme = HTTPBearer(auto_error=False)


@dataclass
class AuthContext:
    user: User
    device: Device


def get_rate_limiter(request: Request) -> RateLimiter:
    return request.app.state.rate_limiter


def get_panel_client(request: Request) -> PanelClient:
    return request.app.state.panel_client


def get_payment_provider(request: Request) -> PaymentProvider:
    return request.app.state.payment_provider


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "127.0.0.1"


async def get_current_auth(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthContext:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing authentication token")

    try:
        payload = decode_access_token(credentials.credentials, settings, expected_role="user")
    except AuthError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token")

    user = await db.get(User, payload["sub"])
    if not user or user.status != "active":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account inactive or blocked")

    device = await db.scalar(
        select(Device).where(
            Device.id == payload.get("did"),
            Device.user_id == user.id,
            Device.is_revoked.is_(False),
        )
    )
    if not device:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Device session revoked")

    return AuthContext(user=user, device=device)


async def get_current_admin(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing admin token")

    try:
        payload = decode_access_token(credentials.credentials, settings, expected_role="admin")
    except AuthError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired admin token")

    admin = await db.get(AdminUser, payload["sub"])
    if not admin or not admin.is_active or not admin.totp_enabled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access denied")

    return admin
