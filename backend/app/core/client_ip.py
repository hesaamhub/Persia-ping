"""
Client IP resolution — deliberately dependency-free.

Kept out of ``app.api.deps`` so the pure-Python unit suite can import it without
FastAPI/SQLAlchemy installed (see ``backend/tests/test_unit_core.py``).
"""

from __future__ import annotations

import ipaddress
from typing import Any, Optional

FALLBACK_CLIENT_IP = "127.0.0.1"


def normalize_ip(candidate: Optional[str]) -> Optional[str]:
    """Return a normalized IP string, or None when the value is missing/garbage."""
    if not candidate:
        return None
    cleaned = candidate.strip().strip('"')
    if not cleaned or cleaned.lower() == "unknown":
        return None
    # Tolerate "[ipv6]:port" and "ipv4:port" forms emitted by some proxies.
    if cleaned.startswith("[") and "]" in cleaned:
        cleaned = cleaned[1 : cleaned.index("]")]
    elif cleaned.count(":") == 1 and "." in cleaned:
        host_part, _, port_part = cleaned.rpartition(":")
        if port_part.isdigit() and host_part:
            cleaned = host_part
    try:
        return str(ipaddress.ip_address(cleaned))
    except ValueError:
        return None


def resolve_client_ip(request: Any) -> str:
    """
    Resolve the real client IP for rate limiting and abuse detection.

    Security note: ``X-Forwarded-For`` is client-controlled. A caller can prepend
    arbitrary values, so the *left-most* entry is never trustworthy — using it lets
    an attacker pick a fresh rate-limit bucket per request and bypass every IP-based
    limiter (login, OTP, attestation nonce, admin login).

    Resolution order, most trustworthy first:
      1. ``X-Real-IP`` — overwritten by our nginx (``$remote_addr``), not appended.
      2. Right-most ``X-Forwarded-For`` entry — appended by our nginx, so it is the
         address nginx actually saw (left entries are attacker-supplied).
      3. ``request.client.host`` — the direct peer.
    """
    headers = getattr(request, "headers", None) or {}
    real_ip = normalize_ip(headers.get("x-real-ip"))
    if real_ip:
        return real_ip

    forwarded = headers.get("x-forwarded-for")
    if forwarded:
        for hop in reversed(str(forwarded).split(",")):
            parsed = normalize_ip(hop)
            if parsed:
                return parsed

    client = getattr(request, "client", None)
    peer = normalize_ip(getattr(client, "host", None) if client else None)
    return peer or FALLBACK_CLIENT_IP
