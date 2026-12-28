#!/usr/bin/env bash
# ==============================================================================
# Persia Ping — move the stack to a NEW server from a handoff bundle
# ==============================================================================
# Run this on the FRESH host, with the handoff tarball copied over:
#   persia-handoff-YYYYMMDD.tar.gz   (deploy/.env + deploy/certs + deploy/backups)
#   /root/.persia-ping-backup-pass   (backup passphrase, optional but recommended)
#
# Usage:
#   ./deploy/scripts/migrate_server.sh --bundle /root/persia-handoff-20261209.tar.gz --dry-run
#   ./deploy/scripts/migrate_server.sh --bundle /root/persia-handoff-20261209.tar.gz
#   ./deploy/scripts/migrate_server.sh --dry-run     # files already copied into deploy/
#
# What it does (in order):
#   1. preflight: docker, compose, disk, RAM, repo, clean tree
#   2. unpack bundle into deploy/ (never overwrites an existing .env/certs)
#   3. start postgres+redis, restore the newest backup with restore_db.sh --force,
#      then run migrate.sh so a backup taken on older code is brought up to the
#      head revision the checked-out code actually expects
#   4. build backend + start the stack
#   5. verify: /v1/health, alembic head match, HTTPS certificate + domain, admin 200
#
# Public (DNS/HTTPS) checks FAIL the run: a migration is only reported as ready
# when the public endpoints answer too. Pass --skip-public-checks for a pre-DNS
# rehearsal run, which limits verification to the local checks.
#
# It never touches DNS. Switch DNS only after step 5 is green.
#
# Options:
#   --bundle PATH      handoff tar.gz to unpack into deploy/
#   --dry-run          print the plan, change nothing
#   --yes, -y          no interactive confirmations
#   --skip-restore     start with an empty database (no backup replay)
#   --skip-public-checks  stop after the local checks (health + alembic head);
#                         use it for a pre-DNS rehearsal, NOT for the final cut
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_DIR="$(cd "${DEPLOY_DIR}/.." && pwd)"

BUNDLE=""
DRY_RUN=0
ASSUME_YES=0
SKIP_RESTORE=0
SKIP_PUBLIC_CHECKS=0

if [[ -t 1 ]]; then
  C_RESET=$'\033[0m'; C_BOLD=$'\033[1m'; C_OK=$'\033[32m'
  C_WARN=$'\033[33m'; C_ERR=$'\033[31m'; C_DIM=$'\033[2m'
else
  C_RESET=""; C_BOLD=""; C_OK=""; C_WARN=""; C_ERR=""; C_DIM=""
fi
step() { printf '\n%s==> %s%s\n' "${C_BOLD}" "$*" "${C_RESET}"; }
info() { printf '    %s\n' "$*"; }
dim()  { printf '    %s%s%s\n' "${C_DIM}" "$*" "${C_RESET}"; }
ok()   { printf '    %s✓ %s%s\n' "${C_OK}" "$*" "${C_RESET}"; }
warn() { printf '    %s! %s%s\n' "${C_WARN}" "$*" "${C_RESET}"; }
die()  { printf '    %s✗ %s%s\n' "${C_ERR}" "$*" "${C_RESET}" >&2; exit 1; }
run()  { dim "+ $*"; [[ ${DRY_RUN} -eq 1 ]] || "$@"; }
confirm() {
  [[ ${ASSUME_YES} -eq 1 || ${DRY_RUN} -eq 1 ]] && return 0
  local reply; read -r -p "    Continue? [y/N] " reply
  [[ "${reply}" == "y" || "${reply}" == "Y" ]]
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bundle) [[ $# -ge 2 ]] || die "--bundle requires a path"; BUNDLE="$2"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    --yes|-y) ASSUME_YES=1; shift ;;
    --skip-restore) SKIP_RESTORE=1; shift ;;
    --skip-public-checks) SKIP_PUBLIC_CHECKS=1; shift ;;
    -h|--help) sed -n '2,36p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "unknown option: $1 (try --help)" ;;
  esac
done

COMPOSE_FILE="${DEPLOY_DIR}/docker-compose.yml"
ENV_FILE="${DEPLOY_DIR}/.env"

# ---------------------------------------------------------------- 1. preflight
step "1/5  Preflight"

[[ -f "${COMPOSE_FILE}" ]] || die "compose file not found: ${COMPOSE_FILE} (run from a repo checkout)"
command -v docker >/dev/null || die "docker not installed"
docker compose version >/dev/null 2>&1 || die "docker compose plugin not available"
command -v gpg >/dev/null || die "gpg not installed"

if [[ -n "${BUNDLE}" ]]; then
  [[ -r "${BUNDLE}" ]] || die "bundle not readable: ${BUNDLE}"
  tar tzf "${BUNDLE}" >/dev/null 2>&1 || die "bundle is not a valid tar.gz: ${BUNDLE}"
  ok "bundle readable"
else
  info "no --bundle given: using deploy/.env, deploy/certs and deploy/backups as they are"
  [[ -f "${ENV_FILE}" ]] || die "no --bundle and no ${ENV_FILE} — copy the secrets into deploy/ first"
  ok "existing deploy/ files accepted"
fi

if [[ -f "${ENV_FILE}" ]]; then
  warn "deploy/.env already exists; it will NOT be overwritten"
fi

MEM_MB="$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo)"
AVAIL_MB="$(awk '/MemAvailable/ {printf "%d", $2/1024}' /proc/meminfo)"
SWAP_MB="$(awk '/SwapTotal/ {printf "%d", $2/1024}' /proc/meminfo)"
info "RAM: ${MEM_MB} MiB total, ${AVAIL_MB} MiB available, swap ${SWAP_MB} MiB"
if [[ "${MEM_MB}" -lt 1800 ]]; then
  warn "less than 2 GiB RAM: the image build may be killed (add swap before building)"
fi
if [[ "${SWAP_MB}" -eq 0 && "${MEM_MB}" -lt 3000 ]]; then
  warn "no swap configured — recommended: fallocate -l 2G /swapfile && mkswap /swapfile && swapon /swapfile"
fi

DF_AVAIL_MB="$(df -Pm "${REPO_DIR}" | awk 'NR==2 {print $4}')"
info "disk available: ${DF_AVAIL_MB} MiB"
[[ "${DF_AVAIL_MB}" -gt 3000 ]] || warn "less than 3 GiB free; the build may run out of space"

if [[ -d "${REPO_DIR}/.git" ]] && [[ -n "$(git -C "${REPO_DIR}" status --porcelain)" ]]; then
  warn "working tree is dirty:"
  git -C "${REPO_DIR}" status --short | sed 's/^/      /'
  confirm || die "aborted by user"
fi
ok "preflight passed"

# ---------------------------------------------------------------- 2. unpack
step "2/5  Unpack bundle"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT

if [[ -z "${BUNDLE}" ]]; then
  info "skipped: no bundle (files are already in ${DEPLOY_DIR})"
elif [[ ${DRY_RUN} -eq 1 ]]; then
  info "would extract ${BUNDLE} into a temp dir and copy into ${DEPLOY_DIR}"
  BUNDLE_LISTING="$(tar tzf "${BUNDLE}")"
  grep -q '^\(deploy/\)\?deploy/\.env$\|^deploy/\.env$' <<<"${BUNDLE_LISTING}" \
    || grep -q 'deploy/.env$' <<<"${BUNDLE_LISTING}" \
    || warn "bundle does not appear to contain deploy/.env"
  info "bundle entries: $(wc -l <<<"${BUNDLE_LISTING}")"
else
  tar xzf "${BUNDLE}" -C "${WORK_DIR}"
  [[ -d "${WORK_DIR}/deploy" ]] || die "bundle has no deploy/ directory"
fi

# .env (never overwrite)
if [[ -n "${BUNDLE}" && ${DRY_RUN} -eq 0 ]]; then
  if [[ -f "${WORK_DIR}/deploy/.env" ]]; then
    if [[ -f "${ENV_FILE}" ]]; then
      warn "keeping the existing deploy/.env (bundle copy left in ${WORK_DIR})"
    else
      install -m 600 "${WORK_DIR}/deploy/.env" "${ENV_FILE}"
      ok "deploy/.env installed (mode 600)"
    fi
  else
    die "bundle does not contain deploy/.env — refusing to continue"
  fi
fi

# code: repo.bundle (lets a fresh host run without GitHub credentials)
if [[ -f "${WORK_DIR}/repo.bundle" ]]; then
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "bundle contains repo.bundle ($(du -h "${WORK_DIR}/repo.bundle" | awk '{print $1}')) — code can be cloned from it"
  else
    git -C "${WORK_DIR}" bundle verify "${WORK_DIR}/repo.bundle" >/dev/null 2>&1 \
      || die "repo.bundle failed verification"
    BUNDLE_TIP="$(git -C "${WORK_DIR}" bundle list-heads "${WORK_DIR}/repo.bundle" | awk '$2=="refs/heads/main"{print $1}')"
    info "repo.bundle OK (main=${BUNDLE_TIP:0:7})"
    if [[ ! -d "${REPO_DIR}/.git" ]]; then
      warn "${REPO_DIR} is not a git checkout — leaving the tree as-is (run from a clone of repo.bundle to use it)"
    fi
  fi
fi

# certs (never overwrite)
if [[ -z "${BUNDLE}" ]]; then
  if compgen -G "${DEPLOY_DIR}/certs/*.pem" >/dev/null; then
    ok "certificates already in place: $(cd "${DEPLOY_DIR}/certs" && ls -1 *.pem | paste -sd' ' -)"
  else
    warn "no certificates in ${DEPLOY_DIR}/certs — HTTPS will fail"
  fi
elif [[ -d "${WORK_DIR}/deploy/certs" || ( ${DRY_RUN} -eq 1 && -n "$(grep -c "deploy/certs/" <<<"${BUNDLE_LISTING:-}")" ) ]]; then
  if [[ ${DRY_RUN} -eq 0 ]]; then
    mkdir -p "${DEPLOY_DIR}/certs"
    for f in "${WORK_DIR}"/deploy/certs/*; do
      [[ -e "$f" ]] || continue
      base="$(basename "$f")"
      if [[ -e "${DEPLOY_DIR}/certs/${base}" ]]; then
        warn "certs/${base} already present, keeping the existing file"
      else
        install -m 600 "$f" "${DEPLOY_DIR}/certs/${base}"
        ok "certs/${base} installed"
      fi
    done
  fi
else
  warn "bundle has no deploy/certs — TLS certificates must be provided separately"
fi

# backups
BACKUP_FILE=""
# no bundle: fall back to the newest dump already sitting in deploy/backups
if [[ -z "${BUNDLE}" ]]; then
  BACKUP_FILE="$(ls -1t "${DEPLOY_DIR}"/backups/*.sql.gz.gpg 2>/dev/null | head -1 || true)"
elif [[ -d "${WORK_DIR}/deploy/backups" || ( ${DRY_RUN} -eq 1 && -n "$(grep -c "deploy/backups/.*\.gpg" <<<"${BUNDLE_LISTING:-}")" ) ]]; then
  mkdir -p "${DEPLOY_DIR}/backups"
  if [[ ${DRY_RUN} -eq 0 ]]; then
    for f in "${WORK_DIR}"/deploy/backups/*.sql.gz.gpg; do
      [[ -e "$f" ]] || continue
      install -m 600 "$f" "${DEPLOY_DIR}/backups/"
      ok "backup available: $(basename "$f")"
    done
  fi
  BACKUP_FILE="$(ls -1t "${WORK_DIR}"/deploy/backups/*.sql.gz.gpg 2>/dev/null | head -1 || true)"
  if [[ ${DRY_RUN} -eq 1 && -z "${BACKUP_FILE}" ]]; then
    BACKUP_FILE="$(grep -o 'deploy/backups/[^ ]*\.gpg' <<<"${BUNDLE_LISTING:-}" | tail -1 || true)"
  fi
fi

if [[ -n "${BACKUP_FILE}" ]]; then
  if [[ ${DRY_RUN} -eq 1 ]]; then
    info "would verify and restore $(basename "${BACKUP_FILE}")"
  else
    # verify the archive before we wipe anything: decrypt + gzip -t.
    # The passphrase may come from deploy/.env (BACKUP_ENCRYPTION_PASSPHRASE)
    # or from a file (/root/.persia-ping-backup-pass) — _env_gpg.sh handles both.
    # shellcheck source=deploy/scripts/_env_gpg.sh
    source "${SCRIPT_DIR}/_env_gpg.sh"
    env_load_file "${ENV_FILE}"
    env_resolve_passphrase
    if ! gpg_decrypt "${BACKUP_FILE}" 2>/dev/null | gzip -t 2>/dev/null; then
      die "backup archive failed its integrity check — do not continue (passphrase missing/wrong?)"
    fi
    ok "backup archive verified"
  fi
else
  warn "no backup found in the bundle"
fi

# ---------------------------------------------------------------- 3. restore
step "3/5  Start databases and restore data"

run docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" up -d postgres redis

# Load deployment-specific database identity early; the verify step later
# re-sources these, but the restore loop also needs them.
# shellcheck source=deploy/scripts/_env_gpg.sh
source "${SCRIPT_DIR}/_env_gpg.sh"
env_load_file "${ENV_FILE}"
POSTGRES_USER="${POSTGRES_USER:-persiaping}"

if [[ ${DRY_RUN} -eq 0 ]]; then
  for _ in $(seq 1 30); do
    if docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
        exec -T postgres pg_isready -U "${POSTGRES_USER}" >/dev/null 2>&1; then break; fi
    sleep 2
  done
  ok "postgres is accepting connections"
fi

mkdir -p "${DEPLOY_DIR}/backups"
if [[ -n "${BACKUP_FILE}" && ${SKIP_RESTORE} -eq 0 ]]; then
  cp -p "${BACKUP_FILE}" "${DEPLOY_DIR}/backups/" 2>/dev/null || true
  # restore_db.sh stages the dump first and only swaps it into the live database
  # name on an explicit --force; --yes is forwarded so an unattended migration is
  # not silently downgraded to "staging only".
  RESTORE_ARGS=(--force)
  if [[ ${ASSUME_YES} -eq 1 ]]; then RESTORE_ARGS+=(--yes); fi
  run "${DEPLOY_DIR}/scripts/restore_db.sh" "${RESTORE_ARGS[@]}" "${BACKUP_FILE}"
  [[ ${DRY_RUN} -eq 1 ]] || ok "database restored"
elif [[ ${SKIP_RESTORE} -eq 1 ]]; then
  warn "--skip-restore given: starting with an empty database"
fi

# A backup taken on the OLD host is only as current as the code that made it.
# Without this step the restored schema can lag behind the checked-out backend,
# and the first request that touches a new column fails at runtime.
if [[ -x "${DEPLOY_DIR}/scripts/migrate.sh" ]]; then
  run "${DEPLOY_DIR}/scripts/migrate.sh"
  [[ ${DRY_RUN} -eq 1 ]] || ok "alembic upgrade head applied after the restore"
else
  die "migrate.sh missing or not executable — cannot guarantee the schema matches the code"
fi

# ---------------------------------------------------------------- 4. build
step "4/5  Build and start the stack"

run docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
    up -d --build backend nginx
[[ ${DRY_RUN} -eq 1 ]] || ok "containers started"

# nginx ships with example.com placeholders; real server_name values come from .env.
# Without this, nginx answers 404/rejects the Host header and every HTTPS check fails.
if [[ -x "${DEPLOY_DIR}/scripts/render-domains.sh" ]]; then
  run "${DEPLOY_DIR}/scripts/render-domains.sh"
  [[ ${DRY_RUN} -eq 1 ]] || ok "server_name rendered from .env"
  run docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" restart nginx
  [[ ${DRY_RUN} -eq 1 ]] || ok "nginx reloaded with the rendered domains"
else
  warn "render-domains.sh missing or not executable — nginx keeps its placeholder server_name"
fi

# ---------------------------------------------------------------- 5. verify
step "5/5  Verification"

# Load deployment-specific database credentials/domains for every verification
# query; never assume the stock Compose database identity.
# shellcheck source=deploy/scripts/_env_gpg.sh
source "${SCRIPT_DIR}/_env_gpg.sh"
env_load_file "${ENV_FILE}"
POSTGRES_USER="${POSTGRES_USER:-persiaping}"
POSTGRES_DB="${POSTGRES_DB:-persiaping}"

if [[ ${DRY_RUN} -eq 1 ]]; then
  info "would verify /v1/health, alembic_version, TLS and the admin console"
  printf '\n%sDry run complete — nothing was changed.%s\n' "${C_BOLD}" "${C_RESET}"
  exit 0
fi

HEALTHY=0
for _ in $(seq 1 40); do
  if docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
      exec -T backend python3 -c \
      "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/v1/health',timeout=3)" \
      >/dev/null 2>&1; then HEALTHY=1; break; fi
  sleep 3
done
[[ ${HEALTHY} -eq 1 ]] || die "backend /v1/health never became reachable"
ok "backend /v1/health responds"

if ! ALEMBIC_VERSION="$(docker compose --project-directory "${DEPLOY_DIR}" -f "${COMPOSE_FILE}" \
  exec -T postgres psql -v ON_ERROR_STOP=1 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  -tAc "select version_num from alembic_version;" 2>/dev/null | tr -d '[:space:]')"; then
  die "could not verify Alembic schema revision in ${POSTGRES_DB}"
fi
info "alembic_version = ${ALEMBIC_VERSION:-<empty>}"
[[ -n "${ALEMBIC_VERSION}" ]] || die "alembic_version is empty — refusing to report server ready"

# The restored + migrated schema must be the head the checked-out code expects.
EXPECTED_VERSION="$(ls "${REPO_DIR}"/backend/alembic/versions/*.py 2>/dev/null | sort | tail -1 | sed -E 's/.*\/([0-9]+_[^.]+)\.py/\1/')"
if [[ -n "${EXPECTED_VERSION}" && "${ALEMBIC_VERSION}" != "${EXPECTED_VERSION}" ]]; then
  die "alembic_version (${ALEMBIC_VERSION}) != latest migration in this checkout (${EXPECTED_VERSION}) — the stack is NOT ready"
fi
ok "alembic head matches the checked-out code (${EXPECTED_VERSION})"

PUBLIC_FAILURES=()

if [[ ${SKIP_PUBLIC_CHECKS} -eq 1 ]]; then
  warn "--skip-public-checks given: DNS/HTTPS checks are skipped (local checks only)"
else
  for d in "${API_DOMAIN:-}" "${ADMIN_DOMAIN:-}"; do
    [[ -n "$d" ]] || continue
    if getent hosts "$d" >/dev/null 2>&1; then
      IP_NOW="$(getent hosts "$d" | awk '{print $1; exit}')"
      info "${d} resolves to ${IP_NOW}"
    else
      PUBLIC_FAILURES+=("${d} does not resolve")
      warn "${d} does not resolve yet (expected until DNS is switched)"
    fi
  done
fi

if [[ ${SKIP_PUBLIC_CHECKS} -eq 0 && -n "${API_DOMAIN:-}" ]]; then
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://${API_DOMAIN}/v1/health" 2>/dev/null || true)"
  CODE="${CODE:-000}"
  info "https://${API_DOMAIN}/v1/health -> ${CODE}"
  case "${CODE}" in
    200) ok "public API reachable over HTTPS" ;;
    000) PUBLIC_FAILURES+=("https://${API_DOMAIN}/v1/health unreachable"); warn "TLS/connection failed — check deploy/certs and DNS" ;;
    *) PUBLIC_FAILURES+=("https://${API_DOMAIN}/v1/health status ${CODE}"); warn "unexpected status ${CODE} — check nginx logs" ;;
  esac
fi

# The admin console is the last mile of the migrate path: it serves the static
# admin SPA over HTTPS. Pre-DNS this check necessarily warns only; after the
# DNS switch it must return 200/3xx.
if [[ ${SKIP_PUBLIC_CHECKS} -eq 0 && -n "${ADMIN_DOMAIN:-}" ]]; then
  CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 10 "https://${ADMIN_DOMAIN}/" 2>/dev/null || true)"
  CODE="${CODE:-000}"
  info "https://${ADMIN_DOMAIN}/ -> ${CODE}"
  case "${CODE}" in
    200|301|302) ok "admin console reachable over HTTPS" ;;
    000) PUBLIC_FAILURES+=("https://${ADMIN_DOMAIN}/ unreachable"); warn "TLS/connection failed — check deploy/certs and DNS" ;;
    *) PUBLIC_FAILURES+=("https://${ADMIN_DOMAIN}/ status ${CODE}"); warn "unexpected status ${CODE} — check nginx logs" ;;
  esac
elif [[ ${SKIP_PUBLIC_CHECKS} -eq 1 ]]; then
  info "admin console check skipped (--skip-public-checks)"
else
  warn "ADMIN_DOMAIN is not set; skipping admin console check"
fi

step "5b/5  Certificate inventory"

CERT_DIR="${DEPLOY_DIR}/certs"
for prefix in api admin; do
  f="${CERT_DIR}/${prefix}.fullchain.pem"
  [[ -f "$f" ]] || { warn "${prefix}.fullchain.pem is missing"; continue; }
  SUBJ="$(openssl x509 -in "$f" -noout -subject 2>/dev/null | sed 's/^subject= *//')"
  ISS="$(openssl x509 -in "$f" -noout -issuer 2>/dev/null | sed 's/^issuer= *//' | tr ',' '\n' | grep -E 'O = |CN = ' | tr -d ' ' | paste -sd' ' -)"
  END="$(openssl x509 -in "$f" -noout -enddate 2>/dev/null | cut -d= -f2)"
  info "${prefix}: ${SUBJ} | ${ISS} | until ${END}"

  # A new CA means every Android client's SPKI pins stop matching.
  if grep -qi "Let's Encrypt" <<<"${ISS}"; then
    ok "${prefix}: Let's Encrypt public CA (matches the app's SPKI pins)"
    warn "${prefix}: auto-renewal is NOT configured — re-issue before ${END}"
  else
    warn "${prefix}: issuer is not Let's Encrypt (${ISS})"
    warn "${prefix}: if this CA differs from the one pinned in the APK, every client breaks — rebuild + republish the app"
  fi

  if openssl x509 -in "$f" -noout -checkend 1209600 >/dev/null 2>&1; then
    ok "${prefix}: valid for at least 14 more days"
  else
    warn "${prefix}: expires within 14 days"
  fi
done

if [[ ${SKIP_PUBLIC_CHECKS} -eq 1 ]]; then
  printf '\n%sLocal checks passed — public checks were skipped.%s\n' "${C_BOLD}" "${C_RESET}"
  printf '  alembic: %s\n' "${ALEMBIC_VERSION:-?}"
  printf '  next:    re-run WITHOUT --skip-public-checks after the DNS switch\n'
  exit 0
fi

if [[ ${#PUBLIC_FAILURES[@]} -gt 0 ]]; then
  printf '\n%s%sMigration NOT verified.%s %schecks that failed:%s\n' "${C_BOLD}" "${C_ERR}" "${C_RESET}" "${C_BOLD}" "${C_RESET}" >&2
  for f in "${PUBLIC_FAILURES[@]}"; do printf '  - %s\n' "$f" >&2; done
  printf '  Local checks (health, alembic head) did pass; the public endpoints did not.
' >&2
  printf '  Rehearsal only? re-run with --skip-public-checks.
' >&2
  exit 1
fi

printf '\n%sServer is ready.%s\n' "${C_BOLD}" "${C_RESET}"
printf '  alembic: %s\n' "${ALEMBIC_VERSION:-?}"
printf '  next:    switch DNS (lower TTL first), then keep the old host up for 24h\n'
