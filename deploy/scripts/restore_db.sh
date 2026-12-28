#!/usr/bin/env bash
# Encrypted PostgreSQL restore script for Persia Ping (.sql.gz.gpg)
#
# The restore is split in two phases so that a bad archive can never destroy the
# live database:
#
#   1. STAGING  — the dump is loaded into a throwaway database
#                 (${POSTGRES_DB}_restore_staging) and verified there
#                 (table count, alembic revision, row counts of key tables).
#   2. CUTOVER  — only on explicit request, the verified staging database is
#                 swapped into the production name by RENAME, keeping the previous
#                 database alive as ${POSTGRES_DB}_restore_prev for an instant
#                 rollback. No `DROP SCHEMA public CASCADE` is ever run against the
#                 production database, so a failed restore cannot leave it half-empty.
#
# Usage:
#   ./deploy/scripts/restore_db.sh [--dry-run] <backup.sql.gz.gpg>          # stage + verify only
#   ./deploy/scripts/restore_db.sh --force [--yes] <backup.sql.gz.gpg>      # stage, verify, cutover
#
# Options:
#   --dry-run       Verify passphrase, GPG decryption and gzip stream. No database changes.
#   --staging-only  Stop after staging + verification (the default).
#   --force         Proceed to the cutover after staging verification (also accepted
#                   by older callers/runbooks meaning "overwrite the target database").
#   --cutover       Alias of --force.
#   --yes, -y       Skip the interactive cutover confirmation (implies --force).
#   --staging-db N  Staging database name (default: <POSTGRES_DB>_restore_staging).
#   --target-db N   Production database name (default: POSTGRES_DB from deploy/.env).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(dirname "$SCRIPT_DIR")"

DRY_RUN=false
CUTOVER=false
ASSUME_YES=false
STAGING_DB_OVERRIDE=""
TARGET_DB_OVERRIDE=""
BACKUP_FILE=""

usage() {
  sed -n '2,28p' "$0" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --staging-only)
      CUTOVER=false
      shift
      ;;
    --force|--cutover)
      CUTOVER=true
      shift
      ;;
    --yes|-y)
      ASSUME_YES=true
      CUTOVER=true
      shift
      ;;
    --staging-db)
      [[ $# -ge 2 ]] || { echo "ERROR: --staging-db requires a name" >&2; exit 2; }
      STAGING_DB_OVERRIDE="$2"; shift 2
      ;;
    --target-db)
      [[ $# -ge 2 ]] || { echo "ERROR: --target-db requires a name" >&2; exit 2; }
      TARGET_DB_OVERRIDE="$2"; shift 2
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

# shellcheck source=deploy/scripts/_env_gpg.sh
source "$SCRIPT_DIR/_env_gpg.sh"
env_load_file "$DEPLOY_DIR/.env"
env_resolve_passphrase

: "${BACKUP_ENCRYPTION_PASSPHRASE:?BACKUP_ENCRYPTION_PASSPHRASE must be set (deploy/.env, BACKUP_PASSPHRASE_FILE, or environment)}"
: "${POSTGRES_USER:=persiaping}"
: "${POSTGRES_DB:=persiaping}"

COMPOSE_FILE="$DEPLOY_DIR/docker-compose.yml"
MAINT_DB="postgres"
TARGET_DB="${TARGET_DB_OVERRIDE:-$POSTGRES_DB}"
STAGING_DB="${STAGING_DB_OVERRIDE:-${TARGET_DB}_restore_staging}"
PREV_DB="${TARGET_DB}_restore_prev"

# Tables whose row counts are reported as a sanity signal after a restore.
KEY_TABLES=(users orders subscriptions devices refresh_tokens)

if [[ "$TARGET_DB" == "$STAGING_DB" ]]; then
  echo "ERROR: staging database name must differ from the target ($TARGET_DB)." >&2
  exit 2
fi
for name in "$TARGET_DB" "$STAGING_DB"; do
  [[ "$name" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] \
    || { echo "ERROR: unsafe database name: $name" >&2; exit 2; }
done

admin_sql() {
  docker compose -f "$COMPOSE_FILE" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$MAINT_DB" -tAc "$1"
}

db_sql() {
  local db="$1"; shift
  docker compose -f "$COMPOSE_FILE" exec -T postgres \
    psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$db" "$@"
}

table_count() {
  local db="$1"
  db_sql "$db" -tAc \
    "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';" \
    | tr -d '[:space:]'
}

assert_count() {
  local label="$1" value="$2"
  [[ "$value" =~ ^[0-9]+$ ]] \
    || { echo "ERROR: ${label} probe returned an invalid result: '${value}'" >&2; return 1; }
}

terminate_connections() {
  local db="$1"
  admin_sql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db}' AND pid <> pg_backend_pid();" >/dev/null || true
}

# ------------------------------------------------------------------ 0. preflight
echo "Verifying backup integrity (no database changes): $BACKUP_FILE"
gpg_decrypt "$BACKUP_FILE" | gunzip -t
echo "Backup archive verified cleanly."

if [[ "$DRY_RUN" == "true" ]]; then
  echo "[dry-run] target DB: ${TARGET_DB}, staging DB: ${STAGING_DB}, user: ${POSTGRES_USER}."
  echo "[dry-run] would restore into ${STAGING_DB}, verify it, and only then offer a cutover."
  echo "[dry-run] No database changes were made."
  exit 0
fi

if admin_sql "SELECT 1" >/dev/null; then
  echo "PostgreSQL reachable (user: ${POSTGRES_USER})."
else
  echo "ERROR: Could not reach PostgreSQL; refusing to restore." >&2
  exit 1
fi

# ------------------------------------------------------------------ 1. staging
echo "Phase 1/2 — staging: dropping and recreating '${STAGING_DB}'..."
admin_sql "DROP DATABASE IF EXISTS ${STAGING_DB} WITH (FORCE);"
admin_sql "CREATE DATABASE ${STAGING_DB} OWNER ${POSTGRES_USER};"

echo "Restoring '$BACKUP_FILE' into staging database '${STAGING_DB}'..."
if ! gpg_decrypt "$BACKUP_FILE" \
  | gunzip -c \
  | docker compose -f "$COMPOSE_FILE" exec -T postgres \
      psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$STAGING_DB"; then
  echo "ERROR: restore into staging FAILED. The production database '${TARGET_DB}' was NOT touched." >&2
  echo "Staging database '${STAGING_DB}' kept for inspection; drop it with:" >&2
  echo "  docker compose -f ${COMPOSE_FILE} exec -T postgres dropdb -U ${POSTGRES_USER} ${STAGING_DB}" >&2
  exit 1
fi

echo "Verifying the staged database:"
STAGED_TABLES="$(table_count "$STAGING_DB" || true)"
assert_count "staging table count" "${STAGED_TABLES}" \
  || { echo "ERROR: staging database is unusable (table count: '${STAGED_TABLES}')." >&2; exit 1; }
if [[ "${STAGED_TABLES}" -lt 1 ]]; then
  echo "ERROR: Restore produced an empty/invalid database (table count: '${STAGED_TABLES}')." >&2
  echo "Do NOT cutover to this database. Inspect the backup and re-run." >&2
  exit 1
fi
echo "  staged tables: ${STAGED_TABLES}"

STAGED_REV="$(db_sql "$STAGING_DB" -tAc "SELECT version_num FROM alembic_version;" 2>/dev/null | tr -d '[:space:]' || true)"
if [[ -z "${STAGED_REV}" ]]; then
  echo "ERROR: staging database has no readable alembic_version; refusing to treat it as restorable." >&2
  exit 1
fi
echo "  staged alembic revision: ${STAGED_REV}"

for tbl in "${KEY_TABLES[@]}"; do
  if [[ "$(db_sql "$STAGING_DB" -tAc "SELECT to_regclass('public.${tbl}') IS NOT NULL;" 2>/dev/null | tr -d '[:space:]')" == "t" ]]; then
    echo "  ${tbl}: $(db_sql "$STAGING_DB" -tAc "SELECT count(*) FROM public.${tbl};" | tr -d '[:space:]') row(s)"
  fi
done

echo "Staging restore verified (target would be ${TARGET_DB}, revision ${STAGED_REV})."

if [[ "$CUTOVER" != "true" ]]; then
  cat <<EOF

Phase 2 (cutover) NOT run — staging only.
The verified dump lives in '${STAGING_DB}'. Nothing was changed in '${TARGET_DB}'.
When you are ready to swap it into production (this takes the app offline briefly):

  ./deploy/scripts/restore_db.sh --force ${BACKUP_FILE}

The cutover renames '${TARGET_DB}' to '${PREV_DB}' and '${STAGING_DB}' to
'${TARGET_DB}', so the old data stays available for an instant rollback.
EOF
  exit 0
fi

# ------------------------------------------------------------------ 2. cutover
echo
echo "Phase 2/2 — cutover into '${TARGET_DB}'"
EXISTING_TARGET="$(admin_sql "SELECT count(*) FROM pg_database WHERE datname = '${TARGET_DB}';" | tr -d '[:space:]')"
PREV_EXISTS="$(admin_sql "SELECT count(*) FROM pg_database WHERE datname = '${PREV_DB}';" | tr -d '[:space:]')"

if [[ "$ASSUME_YES" != "true" ]]; then
  if [[ ! -t 0 ]]; then
    echo "ERROR: cutover needs explicit confirmation but stdin is not a terminal." >&2
    echo "Re-run with --yes only if you accept that traffic sees the restored state." >&2
    exit 1
  fi
  target_state="absent"
  if [[ "${EXISTING_TARGET}" == "1" ]]; then target_state="exists"; fi
  prev_state=""
  if [[ "${PREV_EXISTS}" == "1" ]]; then prev_state="  <-- already exists and WILL BE DROPPED"; fi
  echo "  target now : ${TARGET_DB} (${target_state})"
  echo "  incoming   : ${STAGING_DB} (${STAGED_TABLES} tables, revision ${STAGED_REV})"
  echo "  kept aside : ${PREV_DB}${prev_state}"
  printf 'Continue with the cutover? [y/N] '
  read -r reply || reply=""
  [[ "${reply}" == "y" || "${reply}" == "Y" ]] || { echo "Cutover aborted; staging database kept."; exit 1; }
fi

if [[ "${PREV_EXISTS}" == "1" ]]; then
  echo "Dropping stale ${PREV_DB} from a previous cutover..."
  admin_sql "DROP DATABASE IF EXISTS ${PREV_DB} WITH (FORCE);"
fi

echo "Stopping write-side services so no commits land during the swap..."
RUNNING_SERVICES="$(docker compose -f "$COMPOSE_FILE" ps --status running --services 2>/dev/null || true)"
if grep -qx backend <<<"$RUNNING_SERVICES"; then
  docker compose -f "$COMPOSE_FILE" stop backend nginx >/dev/null 2>&1 \
    && echo "  backend + nginx stopped" \
    || echo "  ! could not stop backend/nginx cleanly — check docker compose ps"
else
  echo "  backend not running; nothing to stop"
fi

terminate_connections "$TARGET_DB"

echo "Swapping databases: ${TARGET_DB} -> ${PREV_DB}, ${STAGING_DB} -> ${TARGET_DB}..."
if [[ "${EXISTING_TARGET}" == "1" ]]; then
  if ! admin_sql "ALTER DATABASE ${TARGET_DB} RENAME TO ${PREV_DB};"; then
    echo "ERROR: could not rename ${TARGET_DB} to ${PREV_DB}. Production database is unchanged." >&2
    echo "Usually an active connection: stop backend and retry." >&2
    exit 1
  fi
fi
if ! admin_sql "ALTER DATABASE ${STAGING_DB} RENAME TO ${TARGET_DB};"; then
  echo "ERROR: staging rename failed after ${TARGET_DB} was moved to ${PREV_DB}." >&2
  echo "Recovering: renaming ${PREV_DB} back to ${TARGET_DB}..." >&2
  admin_sql "ALTER DATABASE ${PREV_DB} RENAME TO ${TARGET_DB};" \
    && echo "  rolled back; production database restored to its pre-cutover name." >&2 \
    || echo "  !! automatic rollback FAILED — rename manually: ${PREV_DB} -> ${TARGET_DB}" >&2
  exit 1
fi

echo "Verifying the cutover target:"
FINAL_TABLES="$(table_count "$TARGET_DB" || true)"
FINAL_REV="$(db_sql "$TARGET_DB" -tAc "SELECT version_num FROM alembic_version;" 2>/dev/null | tr -d '[:space:]' || true)"
if ! assert_count "target table count" "${FINAL_TABLES}" || [[ "${FINAL_TABLES}" -lt 1 || "${FINAL_REV}" != "${STAGED_REV}" ]]; then
  echo "ERROR: post-cutover verification FAILED (tables='${FINAL_TABLES}' revision='${FINAL_REV}')." >&2
  echo "Rolling the swap back: ${TARGET_DB} -> ${STAGING_DB}, ${PREV_DB} -> ${TARGET_DB}..." >&2
  terminate_connections "$TARGET_DB"
  admin_sql "ALTER DATABASE ${TARGET_DB} RENAME TO ${STAGING_DB};" || true
  admin_sql "ALTER DATABASE ${PREV_DB} RENAME TO ${TARGET_DB};" \
    && echo "  rolled back: previous database is live again under ${TARGET_DB}." >&2 \
    || echo "  !! automatic rollback FAILED — rename manually: ${PREV_DB} -> ${TARGET_DB}" >&2
  exit 1
fi

echo "Cutover complete: ${TARGET_DB} now holds ${FINAL_TABLES} table(s) at revision ${FINAL_REV}."
echo "The pre-restore database is preserved as '${PREV_DB}'. To discard it once the app is healthy:"
echo "  docker compose -f ${COMPOSE_FILE} exec -T postgres psql -U ${POSTGRES_USER} -d ${MAINT_DB} -c 'DROP DATABASE ${PREV_DB};'"
echo
echo "Best-effort alembic check against the live database:"
if ! docker compose -f "$COMPOSE_FILE" --profile migrate run --rm migrate alembic current; then
  echo "ERROR: 'alembic current' failed after restore." >&2
  echo "The stack may be inconsistent (missing migration). Investigate before restarting the backend." >&2
  exit 1
fi
