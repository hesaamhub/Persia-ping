# Security Policy

## Supported Versions

Security updates are applied to the active `main` branch and the latest tagged Android release.

## Reporting a Vulnerability

Do not open public issues for suspected security vulnerabilities. Report them privately to the repository maintainers using GitHub Private Vulnerability Reporting with:
- Affected area (`backend`, `admin_web`, `flutter_app`, `deploy`, or web preview)
- Reproduction steps
- Impact assessment

## Security Invariants

1. **No Committed Secrets or Pins:** `.env` files, release keystores, TLS keys, and domain-specific SPKI pins are never stored in version control. Android release builds fail closed if `API_BASE_URL` (from which Gradle derives `API_DOMAIN`), `GOOGLE_WEB_CLIENT_ID`, or `SPKI_PINS` (single comma-separated secret containing at least two CA `sha256/<base64>` pins, never leaf certificates) are missing or malformed, and they require the dedicated release keystore rather than a debug key. `SPKI_PIN_EXPIRATION` (ISO date, default `2028-06-01`) drives **both** release enforcement paths — the Android Network Security Config pin-set and OkHttp's `CertificatePinner` — and each is enforced only while the current date is before that expiry. Debug builds disable both paths for local inspection. Release builds strip `android.util.Log` calls through R8 (`-assumenosideeffects` in `proguard-rules.pro`), so pinning/build details never leak to logcat. On regular branch pushes without repository release secrets configured, CI warns and skips signed release packaging; `workflow_dispatch` and `v*` tag releases always fail closed if any required secret is missing.
2. **Mandatory Physical-Device Pin Verification:** Every tagged Android release MUST be verified on a physical Android device before distribution (`GET /v1/config` and sign-in against the production pinned endpoint) to guarantee the baked `SPKI_PINS` match the live CA chain.
3. **Mandatory Admin 2FA:** Admin accounts require TOTP 2FA with step-replay prevention and hashed single-use backup codes. There is no HTTP endpoint to disable 2FA; break-glass recovery requires server-side CLI access (`python -m app.cli reset-admin-2fa`) and `ADMIN_2FA_RESET_SECRET`.
4. **Strict Proxy Trust & CORS:** Forwarded client IP headers are honored only from `TRUSTED_PROXY_CIDRS`. The default single-host Compose profile (`network_mode: host`) uses loopback CIDRs (`127.0.0.1/32,::1/128`) with `DEPLOYMENT_NETWORK_MODE=host`; Docker bridge deployments add the bridge subnet and set `DEPLOYMENT_NETWORK_MODE=bridge`, where loopback-only CIDRs fail closed. Production startup fails closed on weak/duplicate secrets, loopback-only proxy CIDRs under bridge mode, or unreachable Redis.
5. **Refresh Token Family Protection:** Reusing a rotated refresh token revokes the entire token family.
6. **Panel Credential Isolation:** Upstream panel URLs, admin keys, and probe subscriptions are never returned to client APIs.
7. **Trial Tier Isolation:** Free trial accounts never receive Gaming group `7`.
8. **Fail-Closed VPN State:** Android VPN status reports connected only when `libbox` and the TUN interface are actively running **and** an independent exit-IP probe proves traffic actually rode the tunnel: a recorded direct-path baseline, a valid proxied answer, and the two addresses differing. A generic HTTP reachability check (e.g. `generate_204`) can be answered by a captive portal on the direct path, so it is recorded as a diagnostic hint only and never turns a failed verification into "connected". A tunnel that carries no traffic is torn down instead of staying up.

## Rate Limiting Matrix

Two independent layers protect the API. The Nginx layer is coarse and IP-based; the
application layer is Redis-backed, per-account/per-device, and **fails closed** — if shared
Redis state is unreachable the backend returns a controlled `503` instead of degrading to
per-process counters (which would be trivially bypassed with multiple workers).

### Edge layer (`deploy/nginx/nginx.conf`, applied in `deploy/nginx/conf.d/`)

| Zone | Rate | Burst | Applied to |
| --- | --- | --- | --- |
| `api_general` | `30r/s` | `40 nodelay` | all authenticated `/v1/*` traffic (`conf.d/api.conf`) |
| `api_auth` | `120r/m` | `15 nodelay` | `/v1/auth/*`, `/v1/account/*` (`conf.d/api.conf`) |
| `admin_zone` | `120r/m` | `30 nodelay` | admin console API (`conf.d/admin.conf`) |

Exceeding any of these returns `429` (`limit_req_status 429`). `api_auth` is deliberately
per-minute rather than per-second because Iranian mobile carriers use CGNAT, so many
customers share one egress IP; the strict per-account quotas below are what actually stop
credential abuse. **Keep the zone definitions, the `burst` values in `conf.d/`, and this
table in sync** — `deploy/docker-compose.yml` and `backend-ci.yml` validate the config with
`docker compose config` and `nginx -t`.

### Application layer (Redis sliding windows, `backend/app/core/rate_limit.py`)

| Key | Limit | Window | Endpoint |
| --- | --- | --- | --- |
| `app_config:<ip>` | `60` | `60s` | `GET /v1/config` |
| `attest_nonce:<ip>` | `20` | `60s` | `POST /v1/attest/nonce` |
| `auth_google:<ip_hash>:<device_hash>` | `rate_limit_login_per_5m` (default `10`, min `3`) | `300s` | Google sign-in |
| `auth_google_ip:<ip_hash>` | `max(60, login_limit * 6)` | `300s` | Google sign-in, per-IP ceiling |
| `otp_cd:<email_hash>` | `1` | `60s` | OTP resend cooldown |
| `otp_email:<email_hash>` | `5` | `3600s` | OTP requests per address |
| `otp_dev:<device_hash>` | `8` | `3600s` | OTP requests per device |
| `otp_ip:<ip_hash>` | `20` | `3600s` | OTP requests per IP |
| `otp_ip_dev:<ip_hash>:<device_hash>` | `10` | `3600s` | OTP requests per IP+device |
| `otp_verify:<ip_hash>:<email_hash>` | `rate_limit_login_per_5m` (default `10`, min `3`) | `300s` | OTP verification attempts |
| `auth_refresh:<ip>` | `30` | `300s` | `POST /v1/auth/refresh` |
| `create_order:<user_id>` | `10` | `600s` | order creation |
| `admin_login:<ip>` | `rate_limit_login_per_5m` | `300s` | admin password step |
| `admin_totp_ip:<ip>` / `admin_totp_user:<username>` | `5` / `5` | `300s` | admin TOTP verification |
| `admin_totp_confirm_ip:<ip>` / `admin_totp_confirm_user:<username>` | `5` / `5` | `300s` | admin TOTP enrolment confirm |

`rate_limit_login_per_5m` comes from the security policy row and is editable in the admin
console; username casing is normalised so `Admin` and `admin` share one bucket
(`backend/tests/test_panel_sync_remediation.py::test_f10_username_casing_shares_one_rate_limit_bucket`).

### Redis on the host

Redis binds to `127.0.0.1` only (`deploy/docker-compose.yml`), runs with
`--maxmemory 256mb --maxmemory-policy noeviction` so rate-limit and nonce keys are never
silently evicted, and authenticates with `REDIS_PASSWORD`. The healthcheck passes the
password through the `REDISCLI_AUTH` environment variable instead of `-a`, so it does not
appear in the container's argv. `--requirepass` still places the secret in `redis-server`'s
own argv (visible to root and the `docker` group); that residual exposure is documented on
the service itself and is accepted only because the single-host deployment already treats
root as trusted.
