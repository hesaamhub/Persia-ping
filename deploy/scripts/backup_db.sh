#!/usr/bin/env bash
# Encrypted PostgreSQL backup script for Persia Ping
# Schedule via cron: 0 3 * * * /path/to/deploy/scripts/backup_db.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(dirname "$SCRIPT_DIR")"
BACKUP_DIR="${BACKUP_DIR:-$DEPLOY_DIR/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

# shellcheck source=deploy/scripts/_env_gpg.sh
source "$SCRIPT_DIR/_env_gpg.sh"
env_load_file "$DEPLOY_DIR/.env"
env_resolve_passphrase

: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be set (deploy/.env, or BACKUP_PASSPHRASE_FILE)}"
: "${POSTGRES_USER:=persiaping}"
: "${POSTGRES_DB:=persiaping}"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="$BACKUP_DIR/persiaping_${TIMESTAMP}.sql.gz.gpg"

TMP_FILE="${OUT_FILE}.part"
trap 'rm -f "$TMP_FILE"' EXIT

docker compose -f "$DEPLOY_DIR/docker-compose.yml" exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges \
  | gzip -9 \
  | gpg_encrypt "$TMP_FILE"

# Refuse to hand back a hollow archive: verify it decrypts and is valid gzip.
if ! gpg_decrypt "$TMP_FILE" | gzip -t 2>/dev/null; then
  echo "ERROR: backup verification failed (decrypt or gzip check); nothing was kept" >&2
  exit 1
fi

mv -f "$TMP_FILE" "$OUT_FILE"
trap - EXIT
chmod 600 "$OUT_FILE"
find "$BACKUP_DIR" -name "persiaping_*.sql.gz.gpg" -mtime +"$RETENTION_DAYS" -delete
echo "Encrypted backup created: $OUT_FILE"
