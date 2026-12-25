#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Persia Ping — Render Nginx server_name Directives from deploy/.env
# ==============================================================================
# Usage:
#   ./deploy/scripts/render-domains.sh [--dry-run] [--env-file PATH]
#
# Reads API_DOMAIN and ADMIN_DOMAIN (from environment overrides or deploy/.env),
# validates both as strict RFC hostnames, and safely updates `server_name`
# directives in deploy/nginx/conf.d/api.conf and deploy/nginx/conf.d/admin.conf.
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${DEPLOY_DIR}/.env"
DRY_RUN=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --env-file)
      if [[ $# -lt 2 ]]; then
        echo "ERROR: --env-file requires a path argument" >&2
        exit 2
      fi
      ENV_FILE="$2"
      shift 2
      ;;
    -h|--help)
      echo "Usage: $0 [--dry-run] [--env-file PATH]"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

read_env_var() {
  local key="$1"
  local file="$2"
  if [[ ! -f "${file}" ]]; then
    return 0
  fi
  local line
  line="$(grep -E "^${key}=" "${file}" | tail -n 1 || true)"
  if [[ -z "${line}" ]]; then
    return 0
  fi
  local value="${line#*=}"
  # Strip optional surrounding single or double quotes and trailing CR/whitespace.
  value="${value%$'\r'}"
  value="${value#\"}"
  value="${value%\"}"
  value="${value#\'}"
  value="${value%\'}"
  printf '%s' "${value}"
}

API_DOMAIN_VAL="${API_DOMAIN:-$(read_env_var "API_DOMAIN" "${ENV_FILE}")}"
ADMIN_DOMAIN_VAL="${ADMIN_DOMAIN:-$(read_env_var "ADMIN_DOMAIN" "${ENV_FILE}")}"

validate_domain() {
  local label="$1"
  local domain="$2"
  local regex='^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$'
  if [[ -z "${domain}" ]]; then
    echo "ERROR: ${label} is empty. Set it in ${ENV_FILE} or as an environment variable." >&2
    exit 1
  fi
  if [[ ! "${domain}" =~ ${regex} ]]; then
    echo "ERROR: ${label}='${domain}' is not a valid FQDN hostname." >&2
    exit 1
  fi
  if [[ "${domain}" == *.example.com || "${domain}" == "example.com" ]]; then
    echo "WARN: ${label} uses placeholder domain '${domain}'. Replace with your real production domain before TLS issuance." >&2
  fi
}

validate_domain "API_DOMAIN" "${API_DOMAIN_VAL}"
validate_domain "ADMIN_DOMAIN" "${ADMIN_DOMAIN_VAL}"

if [[ "${API_DOMAIN_VAL}" == "${ADMIN_DOMAIN_VAL}" ]]; then
  echo "ERROR: API_DOMAIN and ADMIN_DOMAIN must be distinct subdomains for isolation." >&2
  exit 1
fi

update_conf() {
  local conf_path="$1"
  local domain="$2"
  if [[ ! -f "${conf_path}" ]]; then
    echo "ERROR: Nginx config not found: ${conf_path}" >&2
    exit 1
  fi

  local tmp_file
  tmp_file="$(mktemp "${conf_path}.XXXXXX")"
  trap 'rm -f "${tmp_file}"' RETURN

  # Replace only server_name directives safely using awk (no sed delimiter injection).
  awk -v dom="${domain}" '
    /^[[:space:]]*server_name[[:space:]]+[^;]+;/ {
      match($0, /^[[:space:]]*/)
      indent = substr($0, RSTART, RLENGTH)
      print indent "server_name " dom ";"
      count++
      next
    }
    { print }
    END {
      if (count == 0) {
        exit 3
      }
    }
  ' "${conf_path}" > "${tmp_file}"

  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[dry-run] Would update ${conf_path} -> server_name ${domain};"
    diff -u "${conf_path}" "${tmp_file}" || true
  else
    mv "${tmp_file}" "${conf_path}"
    echo "Updated ${conf_path} -> server_name ${domain};"
  fi
}

update_conf "${DEPLOY_DIR}/nginx/conf.d/api.conf" "${API_DOMAIN_VAL}"
update_conf "${DEPLOY_DIR}/nginx/conf.d/admin.conf" "${ADMIN_DOMAIN_VAL}"

# Every vhost must serve its OWN certificate (never a shared one): api.conf
# references deploy/certs/api.*, admin.conf references admin.*. A stale or
# hand-edited cert path must not silently serve the wrong domain over TLS.
check_cert_path() {
  local conf_path="$1"
  local expected="$2"
  local actual
  actual="$(grep -E '^[[:space:]]*ssl_certificate[[:space:]]+' "${conf_path}" 2>/dev/null | grep -oE '/etc/nginx/certs/[^;[:space:]]+' | head -1)"
  if [[ "/etc/nginx/certs/${expected}" != "${actual}" ]]; then
    echo "ERROR: ${conf_path} references unexpected certificate: ${actual:-<none>} (expected /etc/nginx/certs/${expected})" >&2
    return 1
  fi
}

fail=0
check_cert_path "${DEPLOY_DIR}/nginx/conf.d/api.conf" "api.fullchain.pem" || fail=1
check_cert_path "${DEPLOY_DIR}/nginx/conf.d/admin.conf" "admin.fullchain.pem" || fail=1
# Check the fullchain/privkey pair is at least present inside the file.
if [[ "${fail}" -eq 0 ]]; then
  for pair in api admin; do
    grep -qE "ssl_certificate /etc/nginx/certs/${pair}\.fullchain\.pem;" "${DEPLOY_DIR}/nginx/conf.d/${pair}.conf" || { echo "ERROR: ${pair}.conf is missing its fullchain reference" >&2; fail=1; }
    grep -qE "ssl_certificate_key /etc/nginx/certs/${pair}\.privkey\.pem;" "${DEPLOY_DIR}/nginx/conf.d/${pair}.conf" || { echo "ERROR: ${pair}.conf is missing its privkey reference" >&2; fail=1; }
  done
fi
[[ "${fail}" -eq 0 ]] || exit 1
