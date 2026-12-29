# Persia Ping Documentation

This directory holds operational runbooks, Architecture Decision Records (ADRs), visual design references, and cross-team handoff specifications for Persia Ping.

> **Deployment boundary:** `docs/` is never bundled into the Android APK or backend runtime container, and the root Next.js app (`/app`, `/components`, `/lib`) is a local interactive showcase/preview and TypeScript contract test harness — it is **never deployed as the production website**.

## Index

### Policies
- [`DATA-RETENTION.md`](DATA-RETENTION.md) — What personal data is stored, in what form, how long it lives, and exactly what account deletion removes or intentionally retains.

### Operational Runbooks
- [`runbooks/tls-renewal.md`](runbooks/tls-renewal.md) — ACME HTTP-01 webroot certificate issuance, renewal automation, Nginx reload, and Android CA SPKI pin safety.
- [`runbooks/backup-restore.md`](runbooks/backup-restore.md) — AES-256 GPG encrypted PostgreSQL backups, off-host storage, dry-run verification, staging-then-cutover restore, and Alembic revision checks.
- [`runbooks/server-update.md`](runbooks/server-update.md) — In-place update of an already deployed host: backup, env guard, migrations, ordered rollback with explicit database-restore consent (Persian).
- [`runbooks/android-release-qa.md`](runbooks/android-release-qa.md) — Release evidence: what `verify-release-apk.sh` proves about the signed APK, and the Android 8–15 device matrix (TUN, network switch, process kill, payment cold start).
- [`runbooks/admin-account-recovery.md`](runbooks/admin-account-recovery.md) — Break-glass admin password/2FA recovery from the host CLI, session invalidation, and post-recovery verification (Persian).
- [`runbooks/panel-sync.md`](runbooks/panel-sync.md) — Reading and draining the `panel_sync_jobs` outbox after an upstream panel outage, slot status/generation semantics, and manual job recovery (Persian).

### Architecture Decision Records (ADRs)
- [`adr/README.md`](adr/README.md) — Product and platform invariants:
  - **ADR-001:** Two-phase free tier (3 days × 1 GiB/day trial → permanent 100 MiB/day free allowance, groups `[1, 6]`, never disabled).
  - **ADR-002:** One device slot = one separate upstream panel user; `plan.max_devices` is the single authoritative device cap.
  - **ADR-003:** Zero upstream panel leakage; server list exclusively from per-user `/sub/<token>/sing_box`; Iran (group 6) neutral shield.
  - **ADR-004:** Play Integrity OFF by default until pre-launch; Email OTP gated behind remote `email_otp_enabled` flag until SMTP is connected.
  - **ADR-005:** Repository licensing — **Status: OPEN / UNDECIDED**.

### Client / Android Handoff Specs
- [`handoff/DEVICE_UX_V2.md`](handoff/DEVICE_UX_V2.md) — Contract changes from backend Phase 9 for Assistant 1 (`flutter_app/**` and `.github/workflows/build-android-apk.yml`).

### Design References
- `design-reference/` — Captured reference screenshots from the local interactive preview.
