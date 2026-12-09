# Security Policy

## Supported Versions

Security updates are applied to the active `main` branch and the latest tagged Android release.

## Reporting a Vulnerability

Do not open public issues for suspected security vulnerabilities. Report them privately to the repository maintainers using GitHub Private Vulnerability Reporting with:
- Affected area (`backend`, `admin_web`, `flutter_app`, `deploy`, or web preview)
- Reproduction steps
- Impact assessment

## Security Invariants

1. **No Committed Secrets or Pins:** `.env` files, release keystores, TLS keys, and domain-specific SPKI pins are never stored in version control. Android release builds fail if `API_DOMAIN` or at least two `SPKI_PINS` are missing.
2. **Mandatory Admin 2FA:** Admin accounts require TOTP 2FA with step-replay prevention and hashed single-use backup codes. There is no HTTP endpoint to disable 2FA; break-glass recovery requires server-side CLI access (`python -m app.cli reset-admin-2fa`) and `ADMIN_2FA_RESET_SECRET`.
3. **Strict Proxy Trust & CORS:** Forwarded client IP headers are honored only from `TRUSTED_PROXY_CIDRS` (`172.30.0.0/24` in Docker Compose). Production startup fails closed on weak/duplicate secrets, loopback-only proxy CIDRs, or unreachable Redis.
4. **Refresh Token Family Protection:** Reusing a rotated refresh token revokes the entire token family.
5. **Panel Credential Isolation:** Upstream panel URLs, admin keys, and probe subscriptions are never returned to client APIs.
6. **Trial Tier Isolation:** Free trial accounts never receive Gaming group `7`.
7. **Fail-Closed VPN State:** Android VPN status reports connected only when `libbox` and the TUN interface are actively running.
