# Persia Ping (پرشیا پینگ)

Persia Ping is a full-stack Android VPN platform with an RTL-first Persian/English Flutter client, sing-box `libbox` VPN service, FastAPI backend, isolated 2FA Admin Console, Nginx reverse proxy stack, and a Next.js showcase/preview web app.

---

## Repository Layout

```text
/backend
  ├── Dockerfile                     # Runtime-only Python 3.12 image (migrations run via deploy/scripts/migrate.sh)
  ├── requirements.txt               # Pinned production runtime dependencies
  ├── requirements-dev.txt           # Dev/CI/test dependencies (pytest, aiosqlite, fakeredis, pip-audit)
  ├── alembic/                       # Async SQLAlchemy migrations (tested forward & backward)
  ├── admin_web/                     # Isolated vanilla-JS Admin 2FA Console (served by Nginx)
  ├── app/
  │   ├── main.py                    # FastAPI app, fail-closed Redis check, X-Request-ID, lifecycle sweepers
  │   ├── cli.py                     # Break-glass CLI (`python -m app.cli reset-admin-2fa`)
  │   ├── core/                      # Typed config, secret-redacting logs, Redis rate limiter, TOTP/backup codes
  │   ├── db/ & models/              # Async SQLAlchemy engine, ORM models, idempotent seeder
  │   ├── services/                  # Circuit breaker, server normalizer, panel client, Tetra98 HMAC, security policy, provisioning
  │   └── api/
  │       ├── v1/routes.py           # /v1/* client API (explicit /v1/devices/bind, read-only /v1/servers)
  │       └── admin/routes.py        # /admin/api/* with mandatory TOTP 2FA, backup codes & RBAC
  └── tests/
      ├── test_unit_core.py          # Pure Python unittest suite (normalizer, crypto, IP trust, rate limit, integrity)
      ├── test_client_contract.py    # Flutter ApiClient <-> FastAPI OpenAPI contract verification
      └── test_api_integration.py    # Full async pytest integration suite (auth, trial, promos, lifecycle, RBAC)
/flutter_app                         # Flutter 3.50.2 Android Client (applicationId: com.persiaping.app)
  ├── pubspec.yaml
  ├── analysis_options.yaml          # Flutter analyzer (`flutter analyze --no-fatal-infos`)
  ├── scripts/build_libbox.sh        # Compiles official SagerNet/sing-box v1.11.15 libbox.aar
  ├── android/app/
  │   ├── build.gradle.kts           # AGP 9 new DSL, keystore signing, build-time API_DOMAIN & SPKI_PINS injection
  │   ├── proguard-rules.pro         # R8 keep rules + release log stripping (-assumenosideeffects on the Log emission methods)
  │   └── src/main/kotlin/com/persiaping/app/
  │       ├── MainActivity.kt        # Pinned OkHttp bridge (httpRequest/downloadBytes), Play Integrity, risk signals
  │       └── PersiaVpnService.kt    # Fail-closed sing-box libbox VpnService
  ├── lib/
  │   ├── core/                      # AppEnv, RTL Persian/English AppStrings, PersiaTheme
  │   ├── data/                      # ApiClient (serialized 401 refresh), NativeBridge, Models, SingboxConfigBuilder
  │   ├── state/app_controller.dart  # Auth, device bind, maintenance/force-update gates, bounded auto-reconnect (PDF #16)
  │   ├── state/reconnect_policy.dart # Pure back-off policy (2s/4s/8s/16s, max 4 attempts) + lifecycle machine
  │   └── ui/                        # Onboarding, Login, Home, Locations, Account, Settings
  ├── scripts/verify-release-apk.sh  # Release-evidence gate on the signed APK (R8, pins, signing)
  └── test/app_test.dart             # Unit & widget test suite
/deploy
  ├── docker-compose.yml           # postgres:16, redis:7, backend, one-shot migrate profile, nginx:1.27 (host networking, 127.0.0.1 loopback)
  ├── .env.example                   # Single source of truth for all backend & deployment environment variables
  ├── nginx/                         # TLS 1.2+, privacy-minimal logs, CGNAT-safe auth & admin rate limits
  └── scripts/
      ├── migrate.sh                 # Explicit one-shot Alembic upgrade helper
      ├── backup_db.sh               # AES-256 GPG encrypted pg_dump backup script
      ├── restore_db.sh              # Two-phase restore: staging verify, then rename-based cutover
      ├── update_server.sh           # In-place update with an ordered, consent-gated rollback
      ├── migrate_server.sh          # Handoff-bundle migration (--skip-public-checks for rehearsal)
      ├── sync-certs-and-reload.sh   # Validated cert sync (SAN + key match) with rollback point
      ├── render-domains.sh          # Safely renders API_DOMAIN & ADMIN_DOMAIN into Nginx conf.d
      └── build_release_apk.sh       # Hardened Android AAB/APK build with build-time SPKI pins
/scripts
  ├── check-env-parity.sh            # Verifies root .env.example and deploy/.env.example declare identical keys
  └── test-all.sh                    # Single command verifying env parity, backend, web, and Flutter suites
/docs                                # Architecture Decision Records (ADRs), operational runbooks & handoff specs
/app, /components, /lib              # Local Next.js 15 interactive showcase/preview & TS contract test harness (NOT deployed as production website)
```

---

## Environment Configuration

All backend and deployment variables are documented in **`deploy/.env.example`** and mirrored in root **`.env.example`**. Key parity between both files is enforced by `./scripts/check-env-parity.sh` (run in `./scripts/test-all.sh` and Backend CI). Never commit `.env`, keystores, TLS private keys, or domain-specific SPKI hashes.

Key production invariants enforced at startup:
- `JWT_SECRET_KEY` and `ADMIN_JWT_SECRET_KEY` must be strong (>= 32 chars) and distinct.
- `FIELD_ENCRYPTION_KEY` must be a valid Fernet key (`python3 -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())'`).
- `TRUSTED_PROXY_CIDRS` must include your reverse proxy subnet. For the default single-host profile (`DEPLOYMENT_NETWORK_MODE=host`), loopback-only CIDRs (`127.0.0.1/32,::1/128`) are correct; for Docker bridge networking set `DEPLOYMENT_NETWORK_MODE=bridge` and add the bridge subnet (e.g. `172.30.0.0/24`). Loopback-only CIDRs fail closed in production under bridge networking.
- `REQUIRE_REDIS_IN_PRODUCTION=true` fails closed if Redis is unreachable at startup in production.

---

## Quick Start — Backend Deployment (Docker Compose)

1. **Create your environment file:**
   ```bash
   cp deploy/.env.example deploy/.env
   ```
   Populate all required secrets and domains (`API_DOMAIN`, `ADMIN_DOMAIN`, `ALLOWED_CORS_ORIGINS`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET_KEY`, `ADMIN_JWT_SECRET_KEY`, `HASH_PEPPER`, `FIELD_ENCRYPTION_KEY`, `ADMIN_BOOTSTRAP_*`, `GOOGLE_CLIENT_ID`, `PANEL_*`, `TETRA98_*`, `TRUSTED_PROXY_CIDRS`).

2. **Render Nginx domains and install TLS certificates:**
   ```bash
   ./deploy/scripts/render-domains.sh --dry-run
   ./deploy/scripts/render-domains.sh
   ```
   Then provision or install TLS certificates into `deploy/certs/` (`api.fullchain.pem`, `api.privkey.pem`, `admin.fullchain.pem`, `admin.privkey.pem`) following [`docs/runbooks/tls-renewal.md`](docs/runbooks/tls-renewal.md).

3. **Start PostgreSQL & Redis, run explicit migrations, then start backend & Nginx:**
   ```bash
   cd deploy
   docker compose up -d postgres redis
   ./scripts/migrate.sh
   docker compose up -d --build backend nginx
   ```

### Guard (ErfJab) Panel Adapter

Set these in `deploy/.env` when using Guard instead of PasarGuard:

```dotenv
PANEL_PROVIDER=guard
PANEL_BASE_URL=https://your-guard-panel.example
PANEL_API_KEY=<new-rotated-guard-api-key>
GUARD_TRIAL_SERVICE_NAME=All Tunnel
GUARD_PAID_SERVICE_NAME=All
```

The adapter uses Guard's subscription/service API and `/api/subscriptions/{username}/links`. It resolves the configured trial and paid service names against Guard's `/api/services` response at provisioning time (defaults: trial/free = `All Tunnel`, paid = `All`), so the numeric IDs do not need to be guessed; each name must match exactly one service. Trial/free traffic limits are reset by the backend once daily at Tehran midnight using Guard's bulk reset endpoint; keep Redis enabled so the reset runs once across backend instances. Gaming-tagged servers are treated as group 7 and remain hidden from trial/free accounts.

**Do not reuse an API key that was pasted into chat. Revoke it in Guard and put the replacement only in `deploy/.env`.** Test the adapter on staging before switching production traffic; the supplied XHTTP VLESS links still need a compatible sing-box core.

4. **Enroll Admin 2FA:**
   Open `https://<ADMIN_DOMAIN>`, enroll mandatory TOTP 2FA on first sign-in, and store the 8 one-time recovery backup codes in an offline password manager.

---

## Android Build & Release

Android pinning uses a **single build-time source of truth**: Gradle reads `API_DOMAIN` and `SPKI_PINS` (minimum 2 CA SPKI SHA-256 hashes) along with `SPKI_PIN_EXPIRATION` (default `2028-06-01`), injects them into `BuildConfig` for OkHttp (`MainActivity.kt`), and generates `network_security_config.xml` for release builds. Both enforcement paths — the Android Network Security Config pin-set and OkHttp's `CertificatePinner` — are driven by the same values and the same expiry date: each is enforced only for release builds whose current date is before that expiry, and both are disabled in debug builds for local inspection. Release builds also strip `android.util.Log` calls through R8 `-assumenosideeffects` (`proguard-rules.pro`), so pinning/build details never leak to logcat. A `SPKI_PIN_EXPIRATION` value in the past or an `isBefore` comparison against a non-expiring date silently disables both enforcement paths — always bump it before it passes.

```bash
# 1. Build sing-box v1.11.15 core
./flutter_app/scripts/build_libbox.sh

# 2. Build signed, obfuscated AAB + split APKs
API_DOMAIN="api.yourdomain.com" \
SPKI_PINS="sha256/<PRIMARY_CA_PIN>,sha256/<BACKUP_CA_PIN>" \
GOOGLE_WEB_CLIENT_ID="<WEB_CLIENT_ID>" \
PP_KEYSTORE_PATH="/secure/persiaping-release.jks" \
PP_KEYSTORE_PASSWORD="..." \
PP_KEY_ALIAS="persiaping" \
PP_KEY_PASSWORD="..." \
./deploy/scripts/build_release_apk.sh
```

In GitHub Actions (`.github/workflows/build-android-apk.yml`):
- Pull requests run `flutter analyze --no-fatal-infos` and `flutter test` via the `flutter-check` job (deduplicating the repeated `flutter test` step inside `build-android-apk` is tracked in [`docs/handoff/DEVICE_UX_V2.md`](docs/handoff/DEVICE_UX_V2.md)).
- Pull requests also run `android-debug-build`: it restores the cached `libbox.aar`, assembles a debug APK (`flutter build apk --debug`) and compiles the instrumentation tests (`assembleDebugAndroidTest`), so a broken Android build fails the PR instead of surfacing at release time. The CI release APK build is unchanged.
- `backend-ci.yml` additionally validates the nginx deployment config (`nginx -t` in the shipped `nginx:1.27-alpine` image with self-signed certs) on every push and PR.
- On regular branch pushes when release secrets are not configured, `build-android-apk` emits a warning and skips signed APK packaging cleanly (keeping CI green).
- On manual `workflow_dispatch` or `v*` version tags, missing or malformed release secrets fail the workflow closed.
- GitHub Releases are published **only** on manual `workflow_dispatch` or `v*` version tags (never automatically on push to `main`).
- `build-android-apk.yml` is the **single** Android release workflow. A dispatched run may name the release tag with the `release_tag` input (the duplicated `build-apk-release.yml` was removed; it skipped `flutter analyze`/`flutter test`, the libbox cache-key convention, and the signing-fingerprint gate).
- Before any artifact is uploaded or published, `flutter_app/scripts/verify-release-apk.sh` proves the release claims against the built APK: R8 stripped every `android.util.Log` **emission** call (`v/d/i/w/e/wtf/println`) from all dex files — while ignoring non-emitting references such as `getStackTraceString`/`isLoggable` — and the packaged network-security resource (located through `aapt2 dump resources`, because AGP renames it) really contains ≥2 SPKI pins for `API_DOMAIN` with an expiration ≥180 days out, the APK is v2-signed by the expected release certificate (debug-signed artifacts are rejected), the manifest declares a typed foreground VPN service with `BIND_VPN_SERVICE`/`ACCESS_NETWORK_STATE`, and the sing-box core ships for `arm64-v8a`. Device-level behaviour (network switch, process kill, payment cold start, Android 8–15 TUN) is a required manual pass documented in [`docs/runbooks/android-release-qa.md`](docs/runbooks/android-release-qa.md).

### GitHub Repository Release Secrets

Configure these secrets under **Settings → Secrets and variables → Actions**:

| Secret | Required | Format & Notes |
| --- | --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Yes | Base64-encoded release `.jks` keystore (`base64 -w 0 release.jks`). |
| `ANDROID_KEYSTORE_PASSWORD` | Yes | Keystore password (also used as the signing key password). |
| `ANDROID_KEY_ALIAS` | Yes | Signing key alias inside the keystore (default `persiaping`). |
| `GOOGLE_WEB_CLIENT_ID` | Yes | Google OAuth 2.0 Web Client ID for Android Google Sign-In. |
| `API_BASE_URL` | Yes* | Production HTTPS base URL without trailing slash (e.g. `https://api.yourdomain.com`). Gradle derives `API_DOMAIN` automatically from `API_BASE_URL`. (*Can also be supplied as a `workflow_dispatch` input.) |
| `SPKI_PINS` | Yes | **Single secret** containing comma-separated CA SPKI hashes: `sha256/<PRIMARY_CA_PIN>,sha256/<BACKUP_CA_PIN>`. Minimum **2** pins, **no spaces or newlines**, and **never pin leaf certificates** (pin intermediate/root CAs only). |
| `SPKI_PIN_EXPIRATION` | Optional | ISO date (`YYYY-MM-DD`, defaults to `2028-06-01`); the generated Android network-security config and OkHttp SPKI pinning use the same expiry. |
| `ANDROID_KEY_FINGERPRINT_SHA256` | Recommended | Base64-encoded SHA-256 certificate fingerprint of the release keystore key (from `apksigner verify --print-certs`). When set, the release workflow aborts if the built APK's signing fingerprint does not match. |

### Mandatory Physical-Device Post-Build Verification Drill

Before distributing any tagged or dispatched release APK:
1. Install the signed release APK on a **physical Android device** (not only an emulator).
2. Launch the app and verify startup `GET /v1/config` succeeds over pinned HTTPS (proving `API_BASE_URL` and `SPKI_PINS` match the live server certificate chain).
3. Complete sign-in (Google Sign-In or Email OTP) and confirm `/v1/me` loads without TLS or Play Integrity errors.
4. If pinning rejects a valid server certificate, inspect the live certificate chain and extract the CA SPKI SHA-256 pin with:
   ```bash
   openssl s_client -servername api.yourdomain.com -connect api.yourdomain.com:443 -showcerts </dev/null 2>/dev/null \
     | awk '/BEGIN CERTIFICATE/{i++} i==2{print} /END CERTIFICATE/ && i==2{exit}' \
     | openssl x509 -pubkey -noout \
     | openssl pkey -pubin -outform der \
     | openssl dgst -sha256 -binary | openssl enc -base64
   ```
   Prefix the output with `sha256/` and pair it with a backup CA pin in the single `SPKI_PINS` secret.

### Common Release-Build & Pinning Failure Modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| `build-android-apk` warns & skips on push | Repository release secrets are not configured yet | Expected on branch pushes; configure all required secrets before running `workflow_dispatch` or pushing a `v*` tag. |
| Workflow fails on `v*` tag / `workflow_dispatch` | One or more required secrets missing | Add the missing secret(s) from the table above and re-run the workflow. |
| Gradle fails validating `SPKI_PINS` | Fewer than 2 pins, missing `sha256/` prefix, or spaces/newlines in secret | Store a single line `sha256/<pin1>,sha256/<pin2>` with no whitespace. |
| App fails `GET /v1/config` with SSLPeerUnverifiedException on device | Leaf certificate was pinned and renewed, or `API_BASE_URL` host doesn't match TLS cert SAN | Re-compute CA/intermediate SPKI hash via `openssl` above, update `SPKI_PINS`, rebuild, and re-run the physical-device drill. |
| Pins stop enforcing after date | `SPKI_PIN_EXPIRATION` passed | Bump `SPKI_PIN_EXPIRATION` and ship a new release. |

---

## Running All Tests Locally

Run one command from the repository root:

```bash
./scripts/test-all.sh
```

Or run individual suites directly:
- **Backend unit + contract + integration tests:**
  ```bash
  cd backend
  python -m compileall -q app tests
  python -m unittest discover -s tests -p "test_unit_*.py" -v
  python -m pytest -v
  ```
- **Next.js web lint, typecheck & TS unit tests:**
  ```bash
  npm run lint && npx tsc --noEmit && npm test
  ```
- **Flutter analysis & tests:**
  ```bash
  cd flutter_app && flutter analyze --no-fatal-infos && flutter test -r expanded
  ```

---

## Documentation Index

- **[`docs/README.md`](docs/README.md)** — Repository documentation index.
- **[`docs/runbooks/tls-renewal.md`](docs/runbooks/tls-renewal.md)** — Let's Encrypt ACME webroot certificate issuance, renewal, and Nginx reload runbook.
- **[`docs/runbooks/backup-restore.md`](docs/runbooks/backup-restore.md)** — Encrypted PostgreSQL backup, restore drill, and Alembic revision verification runbook.
- **[`docs/runbooks/server-update.md`](docs/runbooks/server-update.md)** — In-place update of a deployed host: backup, env guard, migrations, ordered rollback with explicit database-restore consent (Persian).
- **[`docs/runbooks/admin-account-recovery.md`](docs/runbooks/admin-account-recovery.md)** — Break-glass recovery of an admin operator's password and/or TOTP 2FA, host-only, with session invalidation and verification steps.
- **[`docs/runbooks/panel-sync.md`](docs/runbooks/panel-sync.md)** — Reading and draining the panel synchronisation outbox after an upstream outage (`/admin/api/panel/sync-jobs`, `panel/retry-revocations`, stuck slot states).
- **[`docs/DATA-RETENTION.md`](docs/DATA-RETENTION.md)** — PII inventory and data-retention policy, including what account deletion purges and what it intentionally keeps.
- **[`docs/adr/README.md`](docs/adr/README.md)** — Architecture Decision Records (two-phase free tier, device slots, upstream isolation, launch flags, and open licensing status).
- **[`docs/handoff/DEVICE_UX_V2.md`](docs/handoff/DEVICE_UX_V2.md)** — Flutter/Android client handoff specification for Phase 9 backend contract updates.

---

## Operational Runbooks

### 1. Encrypted PostgreSQL Backup & Restore (`.sql.gz.gpg`)
- **Backup:** Run `deploy/scripts/backup_db.sh` via cron. It sources `deploy/.env` and uses `BACKUP_ENCRYPTION_PASSPHRASE` to write `persiaping_<timestamp>.sql.gz.gpg` (AES-256 symmetric GPG). Copy encrypted artifacts to off-host storage.
- **Restore (only supported path — `deploy/scripts/restore_db.sh`):**
  The restore is **two-phase** so a bad archive can never destroy the live database. Phase 1
  loads the dump into `<POSTGRES_DB>_restore_staging` and verifies it (table count,
  `alembic_version`, row counts of `users`/`orders`/`subscriptions`/`devices`/`refresh_tokens`).
  Phase 2 (`--force`) stops `backend`+`nginx`, then swaps by **renaming**:
  `<POSTGRES_DB>` → `<POSTGRES_DB>_restore_prev` and the staging database into the production
  name — the previous database stays available for an instant rollback, and the production
  schema is never dropped up front.
  ```bash
  # 1. Verify archive decryption & gzip integrity without modifying PostgreSQL
  ./deploy/scripts/restore_db.sh --dry-run /path/to/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg

  # 2. Stage + verify only (production untouched); review the reported row counts
  ./deploy/scripts/restore_db.sh /path/to/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg

  # 3. Cutover: stops the writers itself, renames, re-verifies, keeps *_restore_prev
  ./deploy/scripts/restore_db.sh --force /path/to/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
  #    (non-interactive runs must add --yes; on a tty the script asks first)

  # 4. Run any pending migrations and restart backend (still inside deploy/)
  ./scripts/migrate.sh
  docker compose up -d backend nginx
  ```
  See [`docs/runbooks/backup-restore.md`](docs/runbooks/backup-restore.md) for the rollback
  procedure (`_restore_prev` → production name) and the monthly staging drill.

### 2. Rotating `FIELD_ENCRYPTION_KEY`
`FIELD_ENCRYPTION_KEY` encrypts `AdminUser.totp_secret_encrypted` and `PanelAccount.encrypted_sub_url`.
1. Generate a new Fernet key: `NEW_KEY=$(python3 -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')`.
2. Take a fresh encrypted DB backup before rotating.
3. Put the service in brief maintenance mode via Admin Console (`Remote Config -> Maintenance Mode`) or stop `backend`.
4. Run a one-shot re-encryption script inside the backend container using `cryptography.fernet.MultiFernet([Fernet(NEW_KEY), Fernet(OLD_KEY)])` calling `.rotate(token)` on every non-null `admin_users.totp_secret_encrypted` and `panel_accounts.encrypted_sub_url`.
5. Update `FIELD_ENCRYPTION_KEY=$NEW_KEY` in `deploy/.env`, restart `backend`, verify admin login + `GET /v1/servers`, and discard `$OLD_KEY`.

### 3. Admin 2FA Recovery (Lost Authenticator Device)
1. **Primary path (no SSH required):** Sign in on `https://<ADMIN_DOMAIN>` using one of the 8 single-use backup codes generated during TOTP enrollment (`XXXX-XXXX`).
2. **Break-glass CLI path (if all backup codes are lost):** Admin 2FA can **never** be disabled over HTTP. From the server host with `ADMIN_2FA_RESET_SECRET` set in `deploy/.env`:
   ```bash
   cd deploy
   docker compose exec backend python -m app.cli reset-admin-2fa \
     --username <admin_username> \
     --secret "$ADMIN_2FA_RESET_SECRET"
   ```
   This clears the old TOTP secret and backup codes and logs an `admin.2fa_reset_cli` audit entry. The operator must re-enroll TOTP 2FA on their very next login.

### 4. Rotating Android CA SPKI Pins (`SPKI_PINS`)
Always pin **CA / intermediate SPKI hashes** (never leaf certificates) and keep at least two pins active (`current CA` + `backup CA`).
1. Compute the base64 SHA-256 SPKI hash of the upcoming CA certificate:
   ```bash
   openssl x509 -in new-ca.pem -pubkey -noout \
     | openssl pkey -pubin -outform der \
     | openssl dgst -sha256 -binary | openssl enc -base64
   ```
2. Update the `SPKI_PINS` repository secret to include **both** the existing CA pin and the new CA pin (`sha256/<OLD_CA>,sha256/<NEW_CA>`), and bump `SPKI_PIN_EXPIRATION`.
3. Ship a new Android release and wait for active clients to upgrade (use `min_supported_version` / `force_update` in Admin Remote Config if an emergency rotation is required).
4. Only after old clients have upgraded should you switch TLS certificates on Nginx and remove the retired pin in a subsequent release.

### 5. Rotating Upstream Panel & Payment Gateway API Keys
- **Upstream Panel (`PANEL_API_KEY`, `PANEL_API_KEY_SECONDARY`):** Create or rotate the API credential on the panel, set the incoming key in `PANEL_API_KEY_SECONDARY` (or swap `PANEL_API_KEY` directly during maintenance), update `deploy/.env`, restart `backend`, and trigger `POST /admin/api/servers/probe` (or click **Refresh Probe** in Admin Console) to verify the circuit breaker stays `closed` via `GET /admin/api/health`.
- **Tetra98 (`TETRA98_API_KEY`, `TETRA98_WEBHOOK_SECRET`):** Rotate credentials in the gateway dashboard during a low-traffic window, update `deploy/.env`, restart `backend`, and run a small sandbox/test checkout verifying webhook signature verification and order fulfillment in `AuditLog`.
