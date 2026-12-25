#!/usr/bin/env bash
# ==============================================================================
# Persia Ping — One-shot server update (in-place, no fresh install)
# ==============================================================================
# Updates an ALREADY DEPLOYED host: backup -> git pull -> env guard ->
# render domains -> migrate -> rebuild backend+nginx -> health checks.
# Any failure after the code switch triggers an automatic rollback of the
# git checkout and the backend/nginx containers — plus, interactively, of the
# database itself (never silently: --no-db-restore disables it; unattended runs
# keep the migrated database and print the manual restore command).
#
# Usage:
#   ./deploy/scripts/update_server.sh --dry-run     # print the plan, change nothing
#   ./deploy/scripts/update_server.sh               # interactive confirm per phase
#   ./deploy/scripts/update_server.sh --yes         # no prompts (CI / trusted run)
#
# Options:
#   --env-file PATH      deploy/.env to use (default: <repo>/deploy/.env)
#   --skip-backup        do not take a database backup (NOT recommended)
#   --no-rollback        keep the new code if a health check fails
#   --no-db-restore      do NOT restore the database from the backup on rollback
#                         (default: prompt interactively to restore the DB too)
#   --branch NAME        branch to deploy from (default: the checked-out one)
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_DIR="$(cd "${DEPLOY_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.yml"

DRY_RUN=0
ASSUME_YES=0
SKIP_BACKUP=0
NO_ROLLBACK=0
NO_DB_RESTORE=0

ENV_BACKUP=""
DB_BACKUP=""
OLD_REF=""
ROLLBACK_NEEDED=0

# ---------------------------------------------------------------- pretty output
if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'; C_OK=$'\033[32m'
  C_WARN=$'\033[33m'; C_ERR=$'\033[31m'; C_DIM=$'\033[2m'
else
  C_RESET=""; C_BOLD=""; C_OK=""; C_WARN=""; C_ERR=""; C_DIM=""
fi

step()  { printf '\n%s==> %s%s\n' "${C_BOLD}" "$*" "${C_RESET}"; }
info()  { printf '    %s\n' "$*"; }
dim()   { printf '    %s%s%s\n' "${C_DIM}" "$*" "${C_RESET}"; }
ok()    { printf '    %s✓ %s%s\n' "${C_OK}" "$*" "${C_RESET}"; }
warn()  { printf '    %s! %s%s\n' "${C_WARN}" "$*" "${C_RESET}"; }
die()   {
  printf '    %s✗ %s%s\n' "${C_ERR}" "$*" "${C_RESET}" >&2
  if [[ ${ROLLBACK_NEEDED:-0} -eq 1 ]]; then rollback "$*"; fi
  exit 1
}

run() {
  dim "+ $*"
  if [[ ${DRY_RUN} -eq 1 ]]; then
    return 0
  fi
  "$@"
}

confirm() {
  [[ ${ASSUME_YES} -eq 1 ]] && return 0
  [[ ${DRY_RUN} -eq 1 ]] && return 0
  local reply
  read -r -p "    Continue? [y/N] " reply
  [[ "${reply}" == "y" || "${reply}" == "Y" ]]
}

# ---------------------------------------------------------------- arg parsing
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY_RUN=1; shift ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    --skip-backup) SKIP_BACKUP=1; shift ;;
    --no-rollback) NO_ROLLBACK=1; shift ;;
    --no-db-restore) NO_DB_RESTORE=1; shift ;;
    --branch)
      [[ $# -ge 2 ]] || die "--branch requires a name"
      TARGET_BRANCH="$2"; shift 2 ;;
    --env-file)
      [[ $# -ge 2 ]] || die "--env-file requires a path"
      ENV_FILE="$2"; shift 2 ;;
    -h|--help) sed -n '2,25p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option: $1 (try --help)" ;;
  esac
done

# ---------------------------------------------------------------- cleanup
rollback() {
  local reason="$1"
  printf '\n%s!! update failed: %s%s\n' "${C_ERR}" "${reason}" "${C_ERR}"
  [[ ${NO_ROLLBACK} -eq 1 ]] && { warn "--no-rollback given, keeping the new code"; exit 1; }
  [[ ${ROLLBACK_NEEDED} -eq 1 ]] || { warn "nothing to roll back"; exit 1; }

  warn "rolling back code to ${OLD_REF}"
  if git -C "${REPO_DIR}" reset --hard "${OLD_REF}" >/dev/null 2>&1; then
    ok "code restored to ${OLD_REF}"
  else
    warn "git rollback FAILED — restore manually: git -C ${REPO_DIR} reset --hard ${OLD_REF}"
  fi
  if [[ -n "${ENV_BACKUP}" && -f "${ENV_BACKUP}" ]]; then
    cp -p "${ENV_BACKUP}" "${ENV_FILE}" && ok ".env restored from ${ENV_BACKUP}"
  fi
  warn "rebuilding containers on the old code"
  docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
    up -d --build backend nginx >/dev/null 2>&1 \
    && ok "previous version is serving again" \
    || warn "container rebuild failed — check: docker compose ps && docker compose logs backend"
  # The database may have been migrated by this update. Roll back it too, so the
  # system is coherent (code + DB back to the last known-good state) — but only
  # when the operator actually agrees. Restoring drops the current schema and
  # replays the backup taken before the update, so it must never happen silently.
  if [[ -z "${DB_BACKUP}" ]]; then
    warn "no database backup was recorded; the database cannot be rolled back automatically"
  elif [[ ${DRY_RUN} -eq 1 ]]; then
    info "would restore the database from ${DB_BACKUP} (dropped schema + replayed backup)"
  elif [[ ${NO_DB_RESTORE} -eq 1 ]]; then
    warn "--no-db-restore given: keeping the migrated database"
    info "to restore it manually: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
  elif [[ ${ASSUME_YES} -eq 1 ]] || ! [[ -t 0 ]]; then
    # Interactive confirmation is impossible in unattended / piped runs, so do
    # NOT restore silently — the default there is keep the migrated database.
    warn "interactive confirmation unavailable (unattended or non-tty stdin) — NOT restoring the database automatically"
    info "to restore it manually: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
  else
    printf '    Restore the database from %s?\n' "${DB_BACKUP}"
    printf '    This DROPS the public schema and replays the backup — every change written since the backup is lost.\n'
    local reply=""
    read -r -p "    Continue? [y/N] " reply || reply=""  # EOF/Ctrl-D -> leave empty -> safe default
    if [[ "${reply}" == "y" || "${reply}" == "Y" ]]; then
      warn "restoring the database from backup (this drops the current schema)..."
      if "${SCRIPT_DIR}/restore_db.sh" --force "${DB_BACKUP}"; then
        ok "database restored to the pre-update state"
      else
        warn "database restore FAILED — code is rolled back but the database stays on the NEW schema"
        info "investigate manually: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
      fi
    else
      warn "database NOT restored — it stays on the schema the update applied"
      info "to restore it manually: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
    fi
  fi
  exit 1
}
trap 'rollback "unexpected error on line $LINENO"' ERR

# ---------------------------------------------------------------- 0. preflight
step "0/7  Preflight"

[[ -d "${REPO_DIR}/.git" ]] || die "${REPO_DIR} is not a git repository"
[[ -f "${COMPOSE_FILE}" ]] || die "compose file not found: ${COMPOSE_FILE}"
[[ -f "${ENV_FILE}" ]] || die "env file not found: ${ENV_FILE} (pass --env-file)"
command -v docker >/dev/null || die "docker not found"
command -v git >/dev/null || die "git not found"

OLD_REF="$(git -C "${REPO_DIR}" rev-parse HEAD)"
CURRENT_BRANCH="$(git -C "${REPO_DIR}" rev-parse --abbrev-ref HEAD)"
info "repo:    ${REPO_DIR}"
info "branch:  ${CURRENT_BRANCH}"
info "current: ${OLD_REF:0:7}"
info "env:     ${ENV_FILE}"

if [[ -n "$(git -C "${REPO_DIR}" status --porcelain)" ]]; then
  warn "working tree is dirty:"
  git -C "${REPO_DIR}" status --short | sed 's/^/      /'
  git -C "${REPO_DIR}" stash push -u -m "update_server preflight $(date -u +%Y%m%dT%H%M%SZ)" >/dev/null
  ok "changes stashed (recover with: git stash list / git stash pop)"
fi

docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" config >/dev/null \
  || die "docker compose config is invalid — fix compose/.env first"
ok "compose config valid"

# ---------------------------------------------------------------- 1. env guard
step "1/7  Environment guard"

# shellcheck source=deploy/scripts/_env_gpg.sh
source "${SCRIPT_DIR}/_env_gpg.sh"
env_load_file "${ENV_FILE}" --override

if ! grep -qE '^PLAY_INTEGRITY_ENFORCE=' "${ENV_FILE}"; then
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "would append PLAY_INTEGRITY_ENFORCE=false"
  else
    ENV_BACKUP="${ENV_FILE}.bak.$(date -u +%Y%m%dT%H%M%SZ)"
    cp -p "${ENV_FILE}" "${ENV_BACKUP}"
    printf 'PLAY_INTEGRITY_ENFORCE=false\n' >> "${ENV_FILE}"
    ok "PLAY_INTEGRITY_ENFORCE=false appended (backup: ${ENV_BACKUP})"
  fi
elif [[ "${PLAY_INTEGRITY_ENFORCE:-false}" == "true" ]]; then
  warn "PLAY_INTEGRITY_ENFORCE=true — Play Integrity is enforced; leave it only if you intend to"
fi

MISSING=()
grep -qE '^TRUSTED_PROXY_CIDRS=' "${ENV_FILE}" || MISSING+=("TRUSTED_PROXY_CIDRS")
grep -qE '^DEPLOYMENT_NETWORK_MODE=' "${ENV_FILE}" || MISSING+=("DEPLOYMENT_NETWORK_MODE")
grep -qE '^REQUIRE_REDIS_IN_PRODUCTION=' "${ENV_FILE}" || MISSING+=("REQUIRE_REDIS_IN_PRODUCTION")

if [[ ${#MISSING[@]} -gt 0 ]]; then
  warn "missing production-critical keys: ${MISSING[*]}"
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "would append defaults for: ${MISSING[*]}"
  else
    [[ -n "${ENV_BACKUP}" ]] || { ENV_BACKUP="${ENV_FILE}.bak.$(date -u +%Y%m%dT%H%M%SZ)"; cp -p "${ENV_FILE}" "${ENV_BACKUP}"; }
    for key in "${MISSING[@]}"; do
      case "${key}" in
        TRUSTED_PROXY_CIDRS) printf 'TRUSTED_PROXY_CIDRS=127.0.0.1/32,::1/128\n' >> "${ENV_FILE}" ;;
        DEPLOYMENT_NETWORK_MODE) printf 'DEPLOYMENT_NETWORK_MODE=host\n' >> "${ENV_FILE}" ;;
        REQUIRE_REDIS_IN_PRODUCTION) printf 'REQUIRE_REDIS_IN_PRODUCTION=true\n' >> "${ENV_FILE}" ;;
      esac
    done
    ok "defaults appended for ${MISSING[*]}"
  fi
else
  ok "TRUSTED_PROXY_CIDRS / REQUIRE_REDIS_IN_PRODUCTION present"
fi

env_load_file "${ENV_FILE}" --override

if [[ -n "${PANEL_PROBE_USER_GROUP_1:-}" && "${PANEL_PROBE_USER_GROUP_1}" == "CHANGE_ME"* ]]; then
  warn "PANEL_PROBE_USER_GROUP_1 still looks like a placeholder"
fi

# ---------------------------------------------------------------- 2. backup
step "2/7  Database backup"

if [[ ${SKIP_BACKUP} -eq 1 ]]; then
  warn "--skip-backup given: no backup will be taken"
elif [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  if [[ ${DRY_RUN} -eq 1 ]]; then
    warn "BACKUP_ENCRYPTION_PASSPHRASE is not set — a real run would abort here"
  else
    warn "BACKUP_ENCRYPTION_PASSPHRASE is not set — refusing to update without a backup"
    die "set BACKUP_ENCRYPTION_PASSPHRASE in ${ENV_FILE} or pass --skip-backup"
  fi
else
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "would run: ./deploy/scripts/backup_db.sh"
  else
    BACKUP_OUT="$(cd "${DEPLOY_DIR}" && ./scripts/backup_db.sh 2>&1 | tee /dev/stderr | grep -oE '/[^ ]+persiaping_[0-9A-Z]+\.sql\.gz\.gpg' | tail -1 || true)"
    DB_BACKUP="${BACKUP_OUT:-}"
    if [[ -n "${DB_BACKUP}" && -s "${DB_BACKUP}" ]]; then
      ok "backup: ${DB_BACKUP}"
    else
      die "backup failed or produced no file — aborting before any change"
    fi
  fi
fi

# ---------------------------------------------------------------- 3. git pull
step "3/7  Fetch latest code"

cd "${REPO_DIR}"
# deploy/nginx/conf.d/*.conf are rendered from .env by render-domains.sh and then
# show up as local modifications, which would make the hard reset below silently
# undo the real server_name values. Pin them first so the pull keeps them.
for conf in "${DEPLOY_DIR}"/nginx/conf.d/*.conf; do
  [[ -f "${conf}" ]] || continue
  git update-index --skip-worktree "${conf}" 2>/dev/null || true
done
run git fetch --prune origin
run git checkout "${CURRENT_BRANCH}"
TARGET_REF="origin/${TARGET_BRANCH:-${CURRENT_BRANCH}}"
git -C "${REPO_DIR}" rev-parse --verify --quiet "${TARGET_REF}" >/dev/null \
  || die "remote ref ${TARGET_REF} not found (no network, or wrong branch: pass --branch)"
NEW_REF="$(git rev-parse "${TARGET_REF}")"
info "${OLD_REF:0:7} -> ${NEW_REF:0:7} on ${CURRENT_BRANCH}"

if [[ "${OLD_REF}" == "${NEW_REF}" ]]; then
  ok "already up to date; continuing with a rebuild anyway"
else
  info "incoming commits:"
  git --no-pager log --oneline "${OLD_REF}..${NEW_REF}" | sed 's/^/      /'
  confirm || die "aborted by user"
  ROLLBACK_NEEDED=1
  run git reset --hard "${NEW_REF}"
  ok "code updated"
  # the reset clears the skip-worktree flags, restore them (see the note above)
  for conf in "${DEPLOY_DIR}"/nginx/conf.d/*.conf; do
    [[ -f "${conf}" ]] || continue
    [[ ${DRY_RUN} -eq 1 ]] || git update-index --skip-worktree "${conf}" 2>/dev/null || true
  done
fi

# ---------------------------------------------------------------- 4. domains
step "4/7  Render nginx domains"

if [[ -x "${DEPLOY_DIR}/scripts/render-domains.sh" ]]; then
  run "${DEPLOY_DIR}/scripts/render-domains.sh" --dry-run
  run "${DEPLOY_DIR}/scripts/render-domains.sh"
  ok "server_name rendered from .env"
else
  warn "render-domains.sh missing or not executable — skipping"
fi

# ---------------------------------------------------------------- 5. migrate
step "5/7  Database migrations"

run docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" up -d postgres redis
if [[ ${DRY_RUN} -eq 0 ]]; then
  for _ in $(seq 1 30); do
    if docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
        exec -T postgres pg_isready -U "${POSTGRES_USER:-persiaping}" >/dev/null 2>&1; then
      break
    fi
    sleep 2
  done
fi
run "${DEPLOY_DIR}/scripts/migrate.sh"

if [[ ${DRY_RUN} -eq 0 ]]; then
  ALEMBIC_VERSION="$(docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
      exec -T postgres psql -U "${POSTGRES_USER:-persiaping}" -d "${POSTGRES_DB:-persiaping}" \
      -tAc "select version_num from alembic_version;" 2>/dev/null | tr -d '[:space:]')"
  info "alembic_version = ${ALEMBIC_VERSION:-<empty>}"
  [[ -n "${ALEMBIC_VERSION}" ]] || die "could not read alembic_version after migrations"

  # Schema preflight: the live schema must match the migration the backend was
  # built from. If alembic applied fewer migrations than the checked-out code
  # expects (e.g. a half-applied 0007), the rebuild would fail at runtime.
  EXPECTED_VERSION="$(cd "${REPO_DIR}" && ls backend/alembic/versions/*.py | sort | tail -1 | sed -E 's/.*\/([0-9]+_[^.]+)\.py/\1/')"
  if [[ -n "${EXPECTED_VERSION}" && "${ALEMBIC_VERSION}" != "${EXPECTED_VERSION}" ]]; then
    die "alembic_version (${ALEMBIC_VERSION}) does not match the latest backend migration (${EXPECTED_VERSION}) — refusing to rebuild on a schema mismatch"
  fi
  ok "migrations applied"
fi

# ---------------------------------------------------------------- 6. rebuild
step "6/7  Rebuild backend + nginx"

run docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
    up -d --build backend nginx
ok "containers recreated"

# ---------------------------------------------------------------- 7. verify
step "7/7  Health checks"

if [[ ${DRY_RUN} -eq 1 ]]; then
  info "would poll /v1/health inside the backend container"
  printf '\n%sDry run complete — nothing was changed.%s\n' "${C_BOLD}" "${C_RESET}"
  exit 0
fi

HEALTHY=0
for _ in $(seq 1 40); do
  if docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
      exec -T backend python3 -c \
      "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/v1/health',timeout=3)" \
      >/dev/null 2>&1; then
    HEALTHY=1; break
  fi
  sleep 3
done
[[ ${HEALTHY} -eq 1 ]] || rollback "/v1/health never became reachable"
ok "backend /v1/health responds"

RUNNING="$(docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" ps --status running --services 2>/dev/null | sort | tr '\n' ' ')"
info "running services: ${RUNNING}"
for svc in postgres redis backend nginx; do
  [[ " ${RUNNING} " == *" ${svc} "* ]] || rollback "service '${svc}' is not running"
done
ok "all core services running"

if [[ -n "${BACKEND_READY_TIMEOUT:-}" ]]; then
  dim "BACKEND_READY_TIMEOUT is set; not used by this script"
fi

ROLLBACK_NEEDED=0
trap - ERR

printf '\n%sUpdate complete:%s %s -> %s\n' "${C_BOLD}" "${C_RESET}" "${OLD_REF:0:7}" "${NEW_REF:0:7}"
printf '  alembic:  %s\n' "${ALEMBIC_VERSION:-?}"
printf '  backup:   %s\n' "${DB_BACKUP:-<skipped>}"
printf '  next:     open https://<ADMIN_DOMAIN>/ and confirm the admin console loads\n'
