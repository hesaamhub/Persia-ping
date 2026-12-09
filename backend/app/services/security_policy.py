from __future__ import annotations

import ipaddress
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.models import AppSetting


def default_security_policy(settings: Settings) -> dict[str, Any]:
    return {
        "enforce_admin_2fa": True,  # Immutable security invariant (always true)
        "play_integrity_enforce": bool(settings.PLAY_INTEGRITY_ENFORCE),
        "max_devices_per_account": 2,
        "admin_session_ttl_minutes": int(settings.JWT_ACCESS_TTL_MINUTES),
        "rate_limit_login_per_5m": 10,
        "block_disposable_emails": True,
        "allowed_admin_cidrs": "",
    }


async def get_security_policy(db: AsyncSession, settings: Settings) -> dict[str, Any]:
    base = default_security_policy(settings)
    row = await db.get(AppSetting, "security_policy")
    if row and isinstance(row.value_json, dict):
        merged = {**base, **row.value_json}
        # Mandatory TOTP 2FA can never be weakened via database settings
        merged["enforce_admin_2fa"] = True
        return merged
    return base


def get_policy_max_devices(policy: dict[str, Any], default: int = 2) -> int:
    raw = policy.get("max_devices_per_account", default)
    try:
        return max(1, int(raw))
    except (TypeError, ValueError):
        return max(1, int(default))


def resolve_effective_max_devices(requested: int, policy: dict[str, Any]) -> int:
    return min(max(1, int(requested)), get_policy_max_devices(policy))


def parse_cidrs(cidrs_csv: str) -> list[ipaddress.IPv4Network | ipaddress.IPv6Network]:
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    for raw in (cidrs_csv or "").split(","):
        token = raw.strip()
        if not token:
            continue
        try:
            networks.append(ipaddress.ip_network(token, strict=False))
        except ValueError as exc:
            raise ValueError(f"Invalid CIDR entry: {token}") from exc
    return networks


def is_ip_allowed_by_cidrs(client_ip: str, cidrs_csv: str) -> bool:
    raw = (cidrs_csv or "").strip()
    if not raw:
        return True
    try:
        networks = parse_cidrs(raw)
    except ValueError:
        return False
    if not networks:
        return True
    try:
        addr = ipaddress.ip_address(client_ip.strip())
    except ValueError:
        return False
    return any(addr in net for net in networks)


def enforce_admin_ip_allowlist(client_ip: str, policy: dict[str, Any]) -> None:
    allowed_cidrs = str(policy.get("allowed_admin_cidrs", "") or "").strip()
    if allowed_cidrs and not is_ip_allowed_by_cidrs(client_ip, allowed_cidrs):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access is restricted to allowed IP ranges",
        )
