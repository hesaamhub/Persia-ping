# Persia Ping (پرشیا پینگ) — Complete Stack (Phases 1, 2 & 3)

Persia Ping is a full-stack Android VPN platform (RTL-first Persian + English, sing-box core, FastAPI backend, isolated 2FA Admin Console, and hardened Android release pipeline):

- **Phase 1 (Complete):** FastAPI backend (`/backend`), PostgreSQL + Alembic migrations, Redis rate limiting & cache, upstream panel v5.6.0 integration with 3 probe users & circuit breaker, Tetra98 v1 payment gateway adapter, isolated Admin 2FA web console (including editable Telegram support URL), Nginx TLS 1.2+ deployment stack (`/deploy`), and unit + integration tests.
- **Phase 2 (Complete):** Flutter Android app (`/app`) with RTL-first Persian/English localization, Light Sky & Obsidian Dark themes, 4-slide onboarding, Google Sign-In & Email OTP login, animated full-world vector map centered on real IP/VPN destination, pinned Deep-Sapphire Earth-Horizon Locations directory with un-zoomed 4:3 flags & per-city ping, Plans & Devices management, Telegram-linked Settings, and sing-box `libbox` `VpnService`.
- **Phase 3 (Complete):** R8/ProGuard obfuscation & log stripping, dual-layer TLS SPKI pinning (`network_security_config.xml` + Dart `SpkiPinValidator`), Play Integrity `cloudProjectNumber` wiring + soft hooking/root/emulator risk signals, strict URL validation, expanded backend/Flutter/Web test suites, and automated release build script (`deploy/scripts/build_release_apk.sh`).

---

## Which client ships?

**`flutter_app/` is the only supported Android artifact** — it is what CI builds,
signs and publishes, and what `deploy/scripts/build_release_apk.sh` now targets.
`app/` is retained as porting source only (it has no Gradle wrapper, no
`settings.gradle.kts`, and previously lived inside the Next.js App Router tree).
See [`CLIENTS.md`](./CLIENTS.md) for the migration checklist before deleting it.

---

## Repository Layout

```text
/backend
  ├── Dockerfile
  ├── requirements.txt
  ├── alembic/
  ├── admin_web/index.html         # Isolated Admin 2FA UI (Users, Orders, Plans & Trial, Telegram Support Link, Category Rules)
  ├── app/
  │   ├── main.py                  # FastAPI app, locked CORS, security headers, 10m probe loop
  │   ├── core/                    # Typed env settings, secret-redacting logs, Redis rate limiter, TOTP/OTP/PBKDF2
  │   ├── db/ & models/            # Async SQLAlchemy engine, 16 ORM tables, idempotent seeder
  │   ├── services/                # Circuit breaker, server normalizer, panel client, Tetra98 HMAC-SHA256, auth, provisioning
  │   └── api/
  │       ├── v1/routes.py         # /v1/* client API (including support_telegram_url on /v1/me)
  │       └── admin/routes.py      # /admin/api/* with mandatory TOTP 2FA & /admin/api/settings/support
  └── tests/
      ├── test_unit_core.py        # Pure Python unittest suite
      └── test_api_integration.py  # Full async pytest integration suite
/flutter_app                       # Flutter Android Client — THE SHIPPED ARTIFACT
  ├── pubspec.yaml
  ├── assets/fonts/                # Bundled Vazirmatn + Inter (no runtime downloads)
  └── android/                     # R8, release network_security_config.xml, OkHttp SPKI pins

/app                               # reference/port-only Flutter source (NOT built; see CLIENTS.md)
  ├── pubspec.yaml
  ├── android/app/
  │   ├── build.gradle.kts         # minSdk 24, targetSdk 35, R8 minification & resource shrinking
  │   ├── proguard-rules.pro       # R8 keep rules (Flutter, libbox, Play Integrity, Tink) + release log stripping
  │   └── src/main/
  │       ├── AndroidManifest.xml  # allowBackup=false, usesCleartextTraffic=false, verified App Links
  │       ├── res/xml/network_security_config.xml  # Global HTTPS-only + SPKI pin-set
  │       └── kotlin/com/persiaping/app/
  │           ├── MainActivity.kt          # VPN/Security channels, FLAG_SECURE, Play Integrity, Frida/Xposed/root risk signals
  │           └── PersiaPingVpnService.kt  # sing-box libbox VpnService, IPv6 TUN protection, DoH, network-switch reset
  ├── lib/
  │   ├── core/
  │   │   ├── config/app_config.dart       # --dart-define API_DOMAIN, SPKI pins, Play Integrity project number, URL validators
  │   │   ├── network/spki_pinning.dart    # Dart-side TLS & SPKI pin validator + hardened Dio adapter
  │   │   ├── network/api_client.dart      # First-party /v1/* client with serialized JWT refresh & ETag encrypted cache
  │   │   ├── security/security_channel.dart
  │   │   └── vpn/singbox_config_builder.dart
  │   ├── features/                        # Onboarding, Login/OTP, Home (animated world map), Locations, Plans, Settings
  │   └── shared/widgets/                  # WorldMapCanvas, CountryFlagWidget, PersiaPingLogo, GlassSurface
  └── test/
      ├── singbox_config_builder_test.dart
      └── security_hardening_test.dart
/deploy
  ├── docker-compose.yml           # postgres:16, redis:7, backend, nginx:1.27
  ├── .env.example
  ├── nginx/                       # TLS 1.2+, privacy-minimal logs, isolated api/admin vhosts
  └── scripts/
      ├── backup_db.sh             # AES-256 GPG encrypted pg_dump cron backup
      └── build_release_apk.sh     # Phase 3 hardened release build, secret scan, R8 obfuscation & SHA-256 sums
```

---

## Quick Start — Backend Deployment (Docker Compose)

1. **Configure environment variables:**
   ```bash
   cp deploy/.env.example deploy/.env
   ```
   Fill in all `CHANGE_ME` values (`API_DOMAIN`, `ADMIN_DOMAIN`, `ALLOWED_CORS_ORIGINS`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET_KEY`, `ADMIN_JWT_SECRET_KEY`, `HASH_PEPPER`, `FIELD_ENCRYPTION_KEY`, `ADMIN_BOOTSTRAP_*`, `GOOGLE_CLIENT_ID`, `SMTP_*`, `PANEL_*`, `TETRA98_*`, `SUPPORT_TELEGRAM_URL`).

2. **Place TLS certificates** in `deploy/certs/` (`api.fullchain.pem`, `api.privkey.pem`, `admin.fullchain.pem`, `admin.privkey.pem`) and update `server_name` in `deploy/nginx/conf.d/*.conf`.

3. **Start the stack (runs Alembic migrations automatically):**
   ```bash
   cd deploy && docker compose up -d --build
   ```

4. **Enroll Admin 2FA & Configure Support Link:**
   Open `https://<ADMIN_DOMAIN>`, enroll mandatory TOTP 2FA on first sign-in, and configure your Telegram support link under **Plans & Trial → Telegram Support Link**.

---

## Phase 3 — Android Production Release Checklist

1. **Extract primary + backup SHA-256 SPKI pins** for your production `API_DOMAIN`:
   ```bash
   openssl s_client -servername api.yourdomain.com -connect api.yourdomain.com:443 </dev/null \
     | openssl x509 -pubkey -noout | openssl pkey -pubin -outform der \
     | openssl dgst -sha256 -binary | openssl enc -base64
   ```
   Update both pins and the domain inside `app/android/app/src/main/res/xml/network_security_config.xml`.

2. **Bundle `libbox.aar`** (sing-box Android core) inside `app/android/app/libs/libbox.aar`.

3. **Run the hardened release build script:**
   ```bash
   chmod +x deploy/scripts/build_release_apk.sh
   API_DOMAIN="api.yourdomain.com" \
   SPKI_PIN_PRIMARY="<PRIMARY_BASE64_PIN>" \
   SPKI_PIN_BACKUP="<BACKUP_BASE64_PIN>" \
   PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER="<GCP_PROJECT_NUMBER>" \
   PP_KEYSTORE_PATH="/secure/persiaping-release.jks" \
   PP_KEYSTORE_PASSWORD="..." \
   PP_KEY_ALIAS="persiaping" \
   PP_KEY_PASSWORD="..." \
   ./deploy/scripts/build_release_apk.sh
   ```

4. **Verify all automated test suites:**
   - **Backend pure-Python unit tests:** `python3 -m unittest discover -s backend/tests -p "test_unit_*.py" -v`
   - **Backend async integration tests:** `cd backend && pytest -v tests/ && pip-audit -r requirements.txt`
   - **Web / Preview unit tests:** `npm ci && npm run check` (typecheck + lint + all `lib/*.test.ts`)
   - **Web production build:** `npm run build`
   - **Flutter client tests:** `cd flutter_app && flutter analyze --fatal-warnings && flutter test`
