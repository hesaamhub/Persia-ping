# Runbook: Encrypted PostgreSQL Backup & Restore

Persia Ping stores user accounts, subscriptions, device-to-panel-slot bindings, payment orders, promo redemptions, and audit logs in PostgreSQL. All backups use AES-256 symmetric GPG encryption via `deploy/scripts/backup_db.sh` and must be restored exclusively via `deploy/scripts/restore_db.sh`.

## Prerequisites
- `deploy/.env` defines `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and a strong `BACKUP_ENCRYPTION_PASSPHRASE` (stored separately in an offline operator vault).
- Off-host backup storage (e.g., encrypted object storage or isolated remote backup server) is configured with append-only retention.

---

## 1. Taking an Encrypted Backup

```bash
cd deploy
./scripts/backup_db.sh
```

- Writes `persiaping_<YYYYMMDDTHHMMSSZ>.sql.gz.gpg` (gzip-compressed SQL dump encrypted with AES-256).
- Copy the `.sql.gz.gpg` artifact off-host immediately after creation.
- Schedule via daily host cron (e.g., `0 2 * * *`) and alert if no fresh artifact appears within 26 hours.

---

## 2. Dry-Run Integrity Verification (Non-Destructive)

Verify passphrase validity, GPG decryption, and gzip integrity without touching PostgreSQL:

```bash
source deploy/.env
./deploy/scripts/restore_db.sh --dry-run deploy/backups/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
```

Run a dry-run check automatically after every scheduled backup and perform a full staging restore drill at least once per month.

---

## 3. Production Restore Procedure

1. **Take a safety snapshot of the current database** (if PostgreSQL is still readable) before overwriting anything.
2. **Stop backend writes** so no half-applied transactions race with the restore:
   ```bash
   cd deploy
   docker compose stop backend
   ```
3. **Run the encrypted restore script** (`--force` is required when replacing an existing non-empty database):
   ```bash
   ./scripts/restore_db.sh --force backups/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
   ```
4. **Confirm Alembic schema revision and apply any newer migrations:**
   ```bash
   ./scripts/migrate.sh
   docker compose --profile migrate run --rm migrate alembic current
   ```
5. **Restart the backend and verify health:**
   ```bash
   docker compose start backend
   docker compose exec backend python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/v1/health', timeout=3).read().decode())"
   ```
6. **Verify Admin Console & Panel Reconciliation:**
   - Sign in to `https://<ADMIN_DOMAIN>` with 2FA.
   - Check `GET /admin/api/health` (database `ok`, upstream circuit `closed`).
   - Review pending panel revocations on the Overview tab and run **Retry Failed Revocations** (`POST /admin/api/panel/retry-revocations`) if any accounts were mid-unbind at backup time.

---

## 4. Key-Coupling Reminder
- `AdminUser.totp_secret_encrypted` and `PanelAccount.encrypted_sub_url` are encrypted at rest with `FIELD_ENCRYPTION_KEY`.
- A database backup can only decrypt those columns if the matching `FIELD_ENCRYPTION_KEY` is preserved alongside `BACKUP_ENCRYPTION_PASSPHRASE` in your offline secret manager.
