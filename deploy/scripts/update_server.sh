#!/usr/bin/env bash
# ==============================================================================
# Persia Ping — One-shot server update (in-place, no fresh install)
# ==============================================================================
# Updates an ALREADY DEPLOYED host: backup -> git pull -> env guard ->
# render domains -> migrate -> rebuild backend+nginx -> health checks.
# Any failure after the code switch triggers an automatic rollback. Its order is
# deliberate: code pointer back -> stop backend/nginx (the writers) -> read the real
# alembic revision -> restore the database ONLY with explicit operator consent ->
# and only then start the old code. Restoring is never silent: --no-db-restore
# disables it, unattended runs keep the migrated database and print the exact
# manual restore command, and --restore-db is the only unattended opt-in.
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
#   --restore-db         pre-grant consent for the destructive DB rollback restore,
#                         so unattended runs may restore without a prompt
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
RESTORE_DB=0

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
    --restore-db) RESTORE_DB=1; shift ;;
    --branch)
      [[ $# -ge 2 ]] || die "--branch requires a name"
      TARGET_BRANCH="$2"; shift 2 ;;
    --env-file)
      [[ $# -ge 2 ]] || die "--env-file requires a path"
      ENV_FILE="$2"; shift 2 ;;
    -h|--help) sed -n '2,28p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option: $1 (try --help)" ;;
  esac
done

if [[ ${RESTORE_DB} -eq 1 && ${NO_DB_RESTORE} -eq 1 ]]; then
  die "--restore-db and --no-db-restore contradict each other (pick one)"
fi
if [[ ${RESTORE_DB} -eq 1 && ${SKIP_BACKUP} -eq 1 ]]; then
  die "--restore-db grants consent for a restore, but --skip-backup means there is nothing to restore from"
fi

# ---------------------------------------------------------------- cleanup
# Alembic revision currently applied to the live database ('' when unreadable).
db_revision() {
  docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
    exec -T postgres psql -U "${POSTGRES_USER:-persiaping}" -d "${POSTGRES_DB:-persiaping}" \
    -tAc "select version_num from alembic_version;" 2>/dev/null | tr -d '[:space:]' || true
}

# Head revision the code at ${OLD_REF} expects (filename stem of the newest migration).
code_head_revision() {
  git -C "${REPO_DIR}" ls-tree --name-only -r "${1}" backend/alembic/versions/ 2>/dev/null \
    | sed -E 's/.*\/([0-9]+_[^.]+)\.py$/\1/' | sort | tail -1 || true
}

# Rollback order matters. Restoring a dump while the new backend is still running
# means the writers keep committing into a schema that is being dropped underneath
# them, and starting the rolled-back code before the restore means old code boots
# against a newer schema (which is exactly what the restore was meant to undo).
# So: code pointer back -> stop the writers -> read the real revision -> restore
# with explicit consent -> only then start the old code.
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

  # 1) stop the writers before any schema decision or restore
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "[dry-run] would stop backend + nginx before touching the database"
  else
    info "stopping write-side services (backend, nginx) before the database decision"
    docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
      stop backend nginx >/dev/null 2>&1 \
      && ok "backend + nginx stopped" \
      || warn "could not stop backend/nginx cleanly — check: docker compose ps"
  fi

  # 2) read the actual database revision instead of assuming what the update left
  local live_rev target_rev
  live_rev="$(db_revision)"
  target_rev="$(code_head_revision "${OLD_REF}")"
  info "database revision now: ${live_rev:-<unreadable>}"
  info "revision expected by ${OLD_REF:0:7}: ${target_rev:-<unknown>}"

  # 3) decide about the database BEFORE any old code is started
  local restore_reason=""
  if [[ -z "${DB_BACKUP}" ]]; then
    warn "no database backup was recorded; the database cannot be rolled back automatically"
  elif [[ -n "${live_rev}" && -n "${target_rev}" && "${live_rev}" == "${target_rev}" ]]; then
    ok "database already matches the rolled-back code (${live_rev}) — no restore needed"
  elif [[ ${NO_DB_RESTORE} -eq 1 ]]; then
    warn "--no-db-restore given: keeping the migrated database (${live_rev:-unknown})"
    info "to restore it manually: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
  elif [[ ${DRY_RUN} -eq 1 ]]; then
    info "[dry-run] would restore the database from ${DB_BACKUP} (drops schema public + replays backup)"
  else
    restore_reason="database is on '${live_rev:-unknown}' but the rolled-back code expects '${target_rev:-unknown}'"
    local consent=0
    if [[ ${RESTORE_DB} -eq 1 ]]; then
      # Consent was granted up-front on the command line — the only way an
      # unattended run may destroy post-backup writes.
      ok "restore consent granted by --restore-db"
      consent=1
    elif [[ -t 0 ]]; then
      printf '    %sRestore the database from %s?%s\n' "${C_BOLD}" "${DB_BACKUP}" "${C_RESET}"
      printf '    Reason: %s\n' "${restore_reason}"
      printf '    This DROPS the public schema and replays the backup — every change written since the backup is lost.\n'
      local reply=""
      read -r -p "    Continue? [y/N] " reply || reply=""  # EOF/Ctrl-D -> empty -> safe default
      [[ "${reply}" == "y" || "${reply}" == "Y" ]] && consent=1
    else
      # Unattended: never restore silently. Leave the migrated database in place
      # and hand the operator an explicit, safe message.
      warn "unattended rollback (no tty) — NOT restoring the database automatically"
      warn "${restore_reason}. Old code will be started against that schema."
      info "if that is wrong, stop here and restore with explicit consent:"
      info "  ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
      info "or re-run the rollback with: ./deploy/scripts/update_server.sh --restore-db"
    fi

    if [[ ${consent} -eq 1 ]]; then
      warn "restoring the database from backup (this drops the current schema)..."
      if "${SCRIPT_DIR}/restore_db.sh" --force "${DB_BACKUP}"; then
        ok "database restored to the pre-update state"
        live_rev="$(db_revision)"
        info "database revision after restore: ${live_rev:-<unreadable>}"
      else
        warn "database restore FAILED — the schema may be partially dropped"
        warn "backend stays DOWN on purpose; do not start it on a half-restored database."
        info "investigate and re-run: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
        info "then start the rolled-back code: ./deploy/scripts/update_server.sh --skip-backup --yes"
        exit 1
      fi
    else
      warn "database NOT restored — it stays on the schema the update applied"
      info "to restore it manually: ./deploy/scripts/restore_db.sh --force ${DB_BACKUP}"
    fi
  fi

  # 4) only now start the old code, so it never boots mid-restore
  warn "rebuilding containers on the old code"
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "[dry-run] would rebuild + start backend and nginx on ${OLD_REF:0:7}"
  elif docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
      up -d --build backend nginx >/dev/null 2>&1; then
    ok "previous version is serving again"
  else
    warn "container rebuild failed — check: docker compose ps && docker compose logs backend"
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
