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

`restore_db.sh` is two-phase by design, so a corrupt or wrong-passphrase archive can never
take the live database down:

| Phase | What it does | Flags |
|-------|--------------|-------|
| 1 — staging | Drops/recreates `<POSTGRES_DB>_restore_staging`, loads the dump there, then verifies table count, `alembic_version`, and row counts of `users`, `orders`, `subscriptions`, `devices`, `refresh_tokens` | default (also `--staging-only`) |
| 2 — cutover | Stops `backend`/`nginx`, then **renames** databases: `<POSTGRES_DB>` → `<POSTGRES_DB>_restore_prev`, `<POSTGRES_DB>_restore_staging` → `<POSTGRES_DB>`. The old database stays addressable for an instant rollback | `--force` (or `--cutover`), `--yes` for non-interactive |

The production schema is never dropped first: if the cutover rename or its verification
fails, the script renames the previous database back.

1. **Verify the archive** (no database changes at all):
   ```bash
   ./deploy/scripts/restore_db.sh --dry-run deploy/backups/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
   ```
2. **Restore into staging and read the report.** Nothing in production has changed yet:
   ```bash
   ./deploy/scripts/restore_db.sh deploy/backups/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
   ```
3. **Cutover** when the staged row counts look right. The script stops the writers itself;
   on a terminal it asks for confirmation, in automation you must opt in with `--yes`:
   ```bash
   ./deploy/scripts/restore_db.sh --force --yes deploy/backups/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
   ```
4. **Confirm Alembic schema revision and apply any newer migrations** (the backup may be
   older than the code that is running):
   ```bash
   ./scripts/migrate.sh
   docker compose --profile migrate run --rm migrate alembic current
   ```
5. **Restart the backend and verify health** (`restore_db.sh` stopped it for the swap):
   ```bash
   docker compose up -d backend nginx
   docker compose exec backend python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8000/v1/health', timeout=3).read().decode())"
   ```
6. **Roll back the cutover if the app misbehaves** — the pre-restore database is still there:
   ```bash
   cd deploy
   docker compose stop backend
   docker compose exec -T postgres psql -U persiaping -d postgres -c 'ALTER DATABASE persiaping RENAME TO persiaping_restore_bad;'
   docker compose exec -T postgres psql -U persiaping -d postgres -c 'ALTER DATABASE persiaping_restore_prev RENAME TO persiaping;'
   docker compose start backend
   ```
7. **Discard the kept-aside copy** only once the stack is confirmed healthy:
   ```bash
   docker compose exec -T postgres psql -U persiaping -d postgres -c 'DROP DATABASE persiaping_restore_prev;'
   ```
8. **Verify Admin Console & Panel Reconciliation:**
   - Sign in to `https://<ADMIN_DOMAIN>` with 2FA.
   - Check `GET /admin/api/health` (database `ok`, upstream circuit `closed`).
   - Review pending panel revocations on the Overview tab and run **Retry Failed Revocations** (`POST /admin/api/panel/retry-revocations`) if any accounts were mid-unbind at backup time.

---

## 4. Key-Coupling Reminder
- `AdminUser.totp_secret_encrypted` and `PanelAccount.encrypted_sub_url` are encrypted at rest with `FIELD_ENCRYPTION_KEY`.
- A database backup can only decrypt those columns if the matching `FIELD_ENCRYPTION_KEY` is preserved alongside `BACKUP_ENCRYPTION_PASSPHRASE` in your offline secret manager.
