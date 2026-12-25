#!/usr/bin/env bash
# Sync freshly-issued Let's Encrypt certs into deploy/certs/ and reload nginx.
#
# Mirrors the steps in docs/runbooks/tls-renewal.md §3 so the renewal cron
# (docs/runbooks/tls-renewal.md §4) references a single, real script instead of
# ad-hoc commands. Never reloads nginx if validation fails — a broken config
# must not take the vhosts down.
#
# Usage:
#   deploy/scripts/sync-certs-and-reload.sh [--dry-run]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(dirname "$SCRIPT_DIR")"
ENV_FILE="${DEPLOY_DIR}/.env"
DRY_RUN=0

for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    -h|--help) grep -E '^#' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "ERROR: unknown argument: $arg" >&2; exit 2 ;;
  esac
done

source "${SCRIPT_DIR}/_env_gpg.sh" 2>/dev/null || true
if [[ -f "${ENV_FILE}" ]]; then
  set -a
  source "${ENV_FILE}"
  set +a
fi

API_DOMAIN="${API_DOMAIN:-}"
ADMIN_DOMAIN="${ADMIN_DOMAIN:-}"

if [[ -z "${API_DOMAIN}" || -z "${ADMIN_DOMAIN}" ]]; then
  echo "ERROR: API_DOMAIN and ADMIN_DOMAIN must be set in ${ENV_FILE}" >&2
  exit 1
fi

CERTS_DIR="${DEPLOY_DIR}/certs"
mkdir -p "${CERTS_DIR}"

copy_cert() {
  local domain="$1"
  local prefix="$2"
  for ext in fullchain.pem privkey.pem; do
    local live_path="${domain}/${ext}"
    if [[ "${DRY_RUN}" -eq 1 ]]; then
      echo "[dry-run] would sync ${prefix}.${ext} from /etc/letsencrypt/live/${live_path}"
      continue
    fi
    docker compose --project-directory "${DEPLOY_DIR}" --profile certbot run --rm --entrypoint sh certbot -c \
      "cat /etc/letsencrypt/live/${live_path}" > "${CERTS_DIR}/${prefix}.${ext}"
    if [[ "${ext}" == "privkey.pem" ]]; then
      chmod 600 "${CERTS_DIR}/${prefix}.${ext}"
    else
      chmod 644 "${CERTS_DIR}/${prefix}.${ext}"
    fi
    [[ -s "${CERTS_DIR}/${prefix}.${ext}" ]] || {
      echo "ERROR: synced ${prefix}.${ext} is empty — refusing to reload" >&2
      return 1
    }
  done
}

copy_cert "${API_DOMAIN}" "api"
copy_cert "${ADMIN_DOMAIN}" "admin"

[[ "${DRY_RUN}" -eq 1 ]] && { echo "[dry-run] would validate and reload nginx"; exit 0; }

# Validate before reloading; a broken config must not restart the stack.
if ! docker compose --project-directory "${DEPLOY_DIR}" exec -T nginx nginx -t; then
  echo "ERROR: nginx -t failed — NOT reloading. Fix deploy/nginx/conf.d or certs first." >&2
  exit 1
fi

docker compose --project-directory "${DEPLOY_DIR}" exec -T nginx nginx -s reload
echo "OK: certs synced and nginx reloaded"
