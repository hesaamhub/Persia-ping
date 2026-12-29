from __future__ import annotations

import ipaddress
from dataclasses import dataclass
from typing import Optional, Sequence

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import IPNetwork, Settings, get_settings
from app.core.rate_limit import RateLimiter
from app.db.session import get_db
from app.models import AdminUser, Device, User
from app.services.auth_service import AuthError, PlayIntegrityVerifier, decode_access_token
from app.services.panel_client import PanelClient
from app.services.payment_provider import PaymentProvider
from app.services.security_policy import enforce_admin_ip_allowlist, get_security_policy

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


def get_integrity_verifier(request: Request) -> Optional[PlayIntegrityVerifier]:
    return getattr(request.app.state, "integrity_verifier", None)


def _parse_ip(raw: Optional[str]) -> Optional[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    if not raw:
        return None
    candidate = raw.strip()
    if not candidate:
        return None
    try:
        return ipaddress.ip_address(candidate)
    except ValueError:
        return None


def _is_trusted_proxy(
    addr: ipaddress.IPv4Address | ipaddress.IPv6Address,
    trusted_networks: Sequence[IPNetwork],
) -> bool:
    return any(addr in net for net in trusted_networks)


def extract_client_ip(
    *,
    peer_ip: Optional[str],
    x_forwarded_for: Optional[str],
    x_real_ip: Optional[str],
    trusted_networks: Sequence[IPNetwork],
) -> str:
    """
    Resolve the real client IP safely without trusting spoofable X-Forwarded-For headers
    from untrusted peers.

    Only when the direct TCP peer IP is inside `trusted_networks` do we inspect
    `X-Forwarded-For` from right-to-left, skipping trusted proxy hops and returning
    the first valid untrusted client IP.
    """
    peer_addr = _parse_ip(peer_ip)
    if peer_addr is None:
        return "127.0.0.1"

    if not _is_trusted_proxy(peer_addr, trusted_networks):
        return str(peer_addr)

    if x_forwarded_for:
        hops = [part.strip() for part in x_forwarded_for.split(",") if part.strip()]
        for hop in reversed(hops):
            hop_addr = _parse_ip(hop)
            if hop_addr is None:
                # Malformed header chain from proxy: fall back safely to peer IP
                return str(peer_addr)
            if not _is_trusted_proxy(hop_addr, trusted_networks):
                return str(hop_addr)

    real_addr = _parse_ip(x_real_ip)
    if real_addr is not None and not _is_trusted_proxy(real_addr, trusted_networks):
        return str(real_addr)

    return str(peer_addr)


def get_client_ip(request: Request) -> str:
    settings: Settings = getattr(request.app.state, "settings", None) or get_settings()
    peer_ip = request.client.host if request.client else "127.0.0.1"
    return extract_client_ip(
        peer_ip=peer_ip,
        x_forwarded_for=request.headers.get("x-forwarded-for"),
        x_real_ip=request.headers.get("x-real-ip"),
        trusted_networks=settings.trusted_proxy_networks,
    )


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
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AdminUser:
    policy = await get_security_policy(db, settings)
    enforce_admin_ip_allowlist(get_client_ip(request), policy)

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing admin token")

    try:
        payload = decode_access_token(credentials.credentials, settings, expected_role="admin")
    except AuthError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired admin token")

    admin = await db.get(AdminUser, payload["sub"])
    if not admin or not admin.is_active or not admin.totp_enabled:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access denied")

    # A token minted before a credential/2FA reset must not keep working. Tokens minted
    # before this column existed are rejected too: the operator signs in once more, and
    # "reset the password" finally means "the old sessions are gone".
    if int(payload.get("sv", 0) or 0) != int(admin.session_version or 1):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "ADMIN_SESSION_REVOKED",
                "message": "This admin session is no longer valid. Please sign in again.",
            },
        )

    return admin
