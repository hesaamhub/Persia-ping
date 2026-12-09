#!/usr/bin/env bash
# Encrypted PostgreSQL restore script for Persia Ping (.sql.gz.gpg)
# Usage:
#   ./deploy/scripts/restore_db.sh [--dry-run] [--force] /path/to/persiaping_YYYYMMDDTHHMMSSZ.sql.gz.gpg
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(dirname "$SCRIPT_DIR")"

DRY_RUN=false
FORCE=false
BACKUP_FILE=""

usage() {
  cat <<'EOF'
Usage: restore_db.sh [--dry-run] [--force] <backup.sql.gz.gpg>

Options:
  --dry-run   Verify passphrase, GPG decryption, and gzip decompression without modifying PostgreSQL.
  --force     Allow overwriting a non-empty database (drops and recreates schema public before restore).
  -h, --help  Show this help message.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --force)
      FORCE=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
    *)
      if [[ -n "$BACKUP_FILE" ]]; then
        echo "ERROR: Multiple backup files provided: '$BACKUP_FILE' and '$1'" >&2
        usage >&2
        exit 2
      fi
      BACKUP_FILE="$1"
      shift
      ;;
  esac
done

if [[ -z "$BACKUP_FILE" ]]; then
  echo "ERROR: Backup file path is required." >&2
  usage >&2
  exit 2
fi

if [[ ! -r "$BACKUP_FILE" ]]; then
  echo "ERROR: Backup file not found or not readable: $BACKUP_FILE" >&2
  exit 1
fi

if [[ -f "$DEPLOY_DIR/.env" ]]; then
  # shellcheck disable=SC1091
  source "$DEPLOY_DIR/.env"
fi

: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be set (in deploy/.env or environment)}"
: "${POSTGRES_USER:=persiaping}"
: "${POSTGRES_DB:=persiaping}"

COMPOSE_FILE="$DEPLOY_DIR/docker-compose.yml"

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[dry-run] Verifying GPG decryption and gzip stream for: $BACKUP_FILE"
  gpg --batch --yes --passphrase-fd 3 -d "$BACKUP_FILE" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE" \
    | gunzip -t
  echo "[dry-run] Backup archive verified cleanly (target DB: ${POSTGRES_DB}, user: ${POSTGRES_USER}). No database changes were made."
  exit 0
fi

TABLE_COUNT="$(
  docker compose -f "$COMPOSE_FILE" exec -T postgres \
    psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
    "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';" \
    | tr -d '[:space:]'
)"

if [[ "${TABLE_COUNT:-0}" -gt 0 && "$FORCE" != "true" ]]; then
  echo "ERROR: Target database '$POSTGRES_DB' is not empty ($TABLE_COUNT table(s) in schema public)." >&2
  echo "Refusing to overwrite existing data without --force. Stop backend and re-run with --force if intentional." >&2
  exit 1
fi

if [[ "${TABLE_COUNT:-0}" -gt 0 && "$FORCE" == "true" ]]; then
  echo "Resetting schema public in '$POSTGRES_DB' (--force enabled)..."
  docker compose -f "$COMPOSE_FILE" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
    -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
fi

echo "Restoring '$BACKUP_FILE' into database '$POSTGRES_DB'..."
gpg --batch --yes --passphrase-fd 3 -d "$BACKUP_FILE" 3<<<"$BACKUP_ENCRYPTION_PASSPHRASE" \
  | gunzip -c \
  | docker compose -f "$COMPOSE_FILE" exec -T postgres \
      psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"

echo "Restore completed. Checking Alembic migration revision:"
docker compose -f "$COMPOSE_FILE" --profile migrate run --rm migrate alembic current
