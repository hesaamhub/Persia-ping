# Security Policy

## Supported Versions

Security updates are applied to the active `main` branch and the latest tagged Android release.

## Reporting a Vulnerability

Do not open public issues for suspected security vulnerabilities. Report them privately to the repository maintainers using GitHub Private Vulnerability Reporting with:
- Affected area (`backend`, `admin_web`, `flutter_app`, `deploy`, or web preview)
- Reproduction steps
- Impact assessment

## Security Invariants

1. **No Committed Secrets or Pins:** `.env` files, release keystores, TLS keys, and domain-specific SPKI pins are never stored in version control. Android release builds fail closed if `API_BASE_URL` (from which Gradle derives `API_DOMAIN`), `GOOGLE_WEB_CLIENT_ID`, or `SPKI_PINS` (single comma-separated secret containing at least two CA `sha256/<base64>` pins, never leaf certificates) are missing or malformed, and they require the dedicated release keystore rather than a debug key. `SPKI_PIN_EXPIRATION` is one ISO date passed to both Android Network Security Config and OkHttp; OkHttp pinning is reported disabled after that date. On regular branch pushes without repository release secrets configured, CI warns and skips signed release packaging; `workflow_dispatch` and `v*` tag releases always fail closed if any required secret is missing.
2. **Mandatory Physical-Device Pin Verification:** Every tagged Android release MUST be verified on a physical Android device before distribution (`GET /v1/config` and sign-in against the production pinned endpoint) to guarantee the baked `SPKI_PINS` match the live CA chain.
3. **Mandatory Admin 2FA:** Admin accounts require TOTP 2FA with step-replay prevention and hashed single-use backup codes. There is no HTTP endpoint to disable 2FA; break-glass recovery requires server-side CLI access (`python -m app.cli reset-admin-2fa`) and `ADMIN_2FA_RESET_SECRET`.
4. **Strict Proxy Trust & CORS:** Forwarded client IP headers are honored only from `TRUSTED_PROXY_CIDRS`. The default single-host Compose profile (`network_mode: host`) uses loopback CIDRs (`127.0.0.1/32,::1/128`) with `DEPLOYMENT_NETWORK_MODE=host`; Docker bridge deployments add the bridge subnet and set `DEPLOYMENT_NETWORK_MODE=bridge`, where loopback-only CIDRs fail closed. Production startup fails closed on weak/duplicate secrets, loopback-only proxy CIDRs under bridge mode, or unreachable Redis.
5. **Refresh Token Family Protection:** Reusing a rotated refresh token revokes the entire token family.
6. **Panel Credential Isolation:** Upstream panel URLs, admin keys, and probe subscriptions are never returned to client APIs.
7. **Trial Tier Isolation:** Free trial accounts never receive Gaming group `7`.
8. **Fail-Closed VPN State:** Android VPN status reports connected only when `libbox` and the TUN interface are actively running.
