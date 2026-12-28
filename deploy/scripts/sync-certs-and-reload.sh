#!/usr/bin/env bash
# Sync freshly-issued Let's Encrypt certs into deploy/certs/ and reload nginx.
#
# Mirrors the steps in docs/runbooks/tls-renewal.md §3 so the renewal cron
# (docs/runbooks/tls-renewal.md §4) references a single, real script instead of
# ad-hoc commands. Never reloads nginx if validation fails — a broken config
# must not take the vhosts down.
#
# Safety model:
#   1. deploy/.env is parsed with the project's safe loader (never `source`d,
#      so values such as `SMTP_FROM_NAME=Persia Ping` cannot execute).
#   2. Certificates are staged as *.new and validated (non-empty, parseable,
#      SAN matches the domain, certificate/public key matches the private key)
#      before anything live is touched.
#   3. Previous live certificates are kept in certs/.previous/ and restored if
#      `nginx -t` rejects the new pair.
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

# shellcheck source=deploy/scripts/_env_gpg.sh
source "${SCRIPT_DIR}/_env_gpg.sh"
if [[ -f "${ENV_FILE}" ]]; then
  env_load_file "${ENV_FILE}" --override
fi

API_DOMAIN="${API_DOMAIN:-}"
ADMIN_DOMAIN="${ADMIN_DOMAIN:-}"

if [[ -z "${API_DOMAIN}" || -z "${ADMIN_DOMAIN}" ]]; then
  echo "ERROR: API_DOMAIN and ADMIN_DOMAIN must be set in ${ENV_FILE}" >&2
  exit 1
fi

CERTS_DIR="${DEPLOY_DIR}/certs"
BACKUP_DIR="${CERTS_DIR}/.previous"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "${CERTS_DIR}"

# Domain:prefix pairs, kept as one list so staging, validation, promotion and
# rollback all iterate in the same order.
CERT_PAIRS=("${API_DOMAIN}:api" "${ADMIN_DOMAIN}:admin")

# Never leave staged .new/.tmp files behind (success path moves them, so this is
# a no-op there).
cleanup_staged() { rm -f "${CERTS_DIR}"/*.pem.new "${CERTS_DIR}"/*.pem.new.tmp; }
trap cleanup_staged EXIT

split_pair() {
  local pair="$1"
  printf '%s' "${pair%%:*}"
}

pair_prefix() {
  local pair="$1"
  printf '%s' "${pair##*:}"
}

fetch_live_cert() {
  # $1 domain, $2 prefix, $3 ext -> ${CERTS_DIR}/${prefix}.${ext}.new
  local domain="$1" prefix="$2" ext="$3"
  local staged="${CERTS_DIR}/${prefix}.${ext}.new"
  local tmp="${staged}.tmp"

  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "[dry-run] would sync ${prefix}.${ext} from /etc/letsencrypt/live/${domain}/${ext}"
    return 0
  fi

  rm -f "${tmp}"
  docker compose --project-directory "${DEPLOY_DIR}" --profile certbot run --rm --entrypoint sh certbot -c \
    "cat /etc/letsencrypt/live/${domain}/${ext}" > "${tmp}"

  if [[ ! -s "${tmp}" ]]; then
    echo "ERROR: synced ${prefix}.${ext} is empty — refusing to continue" >&2
    rm -f "${tmp}"
    return 1
  fi
  mv -f "${tmp}" "${staged}"
}

validate_pair() {
  local prefix="$1" domain="$2"
  local cert="${CERTS_DIR}/${prefix}.fullchain.pem.new"
  local key="${CERTS_DIR}/${prefix}.privkey.pem.new"

  [[ -s "${cert}" ]] || { echo "ERROR: ${prefix}.fullchain.pem is empty" >&2; return 1; }
  [[ -s "${key}" ]] || { echo "ERROR: ${prefix}.privkey.pem is empty" >&2; return 1; }

  openssl x509 -in "${cert}" -noout >/dev/null 2>&1 \
    || { echo "ERROR: ${prefix}.fullchain.pem is not a parseable certificate" >&2; return 1; }
  openssl pkey -in "${key}" -noout >/dev/null 2>&1 \
    || { echo "ERROR: ${prefix}.privkey.pem is not a parseable private key" >&2; return 1; }

  # SAN must really cover the domain. NOTE: `openssl x509 -checkhost` prints a
  # verdict but exits 0 either way on OpenSSL 3.x, so its output is inspected and
  # the SAN list is parsed as the authoritative check.
  local verdict san_line
  verdict="$(openssl x509 -in "${cert}" -noout -checkhost "${domain}" 2>/dev/null || true)"
  if [[ "${verdict}" == *"does NOT match"* ]]; then
    echo "ERROR: ${prefix} certificate does not cover ${domain}" >&2
    return 1
  fi
  san_line="$(openssl x509 -in "${cert}" -noout -text 2>/dev/null \
    | awk '/Subject Alternative Name/{getline; print}' | tr -d ' ')"
  if [[ -n "${san_line}" ]]; then
    if [[ "${san_line}" != *"DNS:${domain}"* ]]; then
      # allow a wildcard parent (DNS:*.example.com covering api.example.com)
      local parent
      parent="*.$(printf '%s' "${domain}" | cut -d. -f2-)"
      if [[ "${san_line}" != *"DNS:${parent}"* ]]; then
        echo "ERROR: ${prefix} certificate SAN '${san_line}' does not include ${domain}" >&2
        return 1
      fi
    fi
  else
    # No SAN extension: fall back to the subject CN, like a strict verifier would.
    local cn
    cn="$(openssl x509 -in "${cert}" -noout -subject -nameopt multiline 2>/dev/null \
      | awk -F'= ' '/commonName/{print $2}' | head -1)"
    if [[ "${cn}" != "${domain}" ]]; then
      echo "ERROR: ${prefix} certificate has no SAN and CN '${cn:-<none>}' != ${domain}" >&2
      return 1
    fi
  fi

  local cert_pub key_pub
  cert_pub="$(openssl x509 -in "${cert}" -noout -pubkey 2>/dev/null \
    | openssl pkey -pubin -pubout -outform DER 2>/dev/null \
    | openssl dgst -sha256 2>/dev/null | awk '{print $NF}')"
  key_pub="$(openssl pkey -in "${key}" -pubout -outform DER 2>/dev/null \
    | openssl dgst -sha256 2>/dev/null | awk '{print $NF}')"
  if [[ -z "${cert_pub}" || "${cert_pub}" != "${key_pub}" ]]; then
    echo "ERROR: ${prefix} certificate and private key do not match" >&2
    return 1
  fi
}

backup_and_promote() {
  local prefix="$1"
  local ext live staged bak
  for ext in fullchain.pem privkey.pem; do
    live="${CERTS_DIR}/${prefix}.${ext}"
    staged="${live}.new"
    if [[ -f "${live}" ]]; then
      mkdir -p "${BACKUP_DIR}"
      cp -p "${live}" "${BACKUP_DIR}/${prefix}.${ext}.${STAMP}"
    fi
    mv -f "${staged}" "${live}"
    if [[ "${ext}" == "privkey.pem" ]]; then
      chmod 600 "${live}"
    else
      chmod 644 "${live}"
    fi
  done
}

restore_previous() {
  local prefix="$1"
  local ext live bak
  for ext in fullchain.pem privkey.pem; do
    live="${CERTS_DIR}/${prefix}.${ext}"
    bak="${BACKUP_DIR}/${prefix}.${ext}.${STAMP}"
    if [[ -f "${bak}" ]]; then
      cp -p "${bak}" "${live}"
    else
      # First-ever issuance: the previous state was "no file".
      rm -f "${live}"
    fi
  done
}

# 1. Stage both pairs without touching the live files.
for pair in "${CERT_PAIRS[@]}"; do
  for ext in fullchain.pem privkey.pem; do
    fetch_live_cert "$(split_pair "${pair}")" "$(pair_prefix "${pair}")" "${ext}"
  done
done

if [[ "${DRY_RUN}" -eq 1 ]]; then
  echo "[dry-run] would validate certificates and reload nginx"
  exit 0
fi

# 2. Validate everything before promoting anything.
for pair in "${CERT_PAIRS[@]}"; do
  validate_pair "$(pair_prefix "${pair}")" "$(split_pair "${pair}")"
done

# 3. Promote, keeping a rollback point.
for pair in "${CERT_PAIRS[@]}"; do
  backup_and_promote "$(pair_prefix "${pair}")"
done

# 4. Validate the live config; on failure restore the exact previous files and
#    leave nginx running with its current (old) certificates.
if ! docker compose --project-directory "${DEPLOY_DIR}" exec -T nginx nginx -t; then
  echo "ERROR: nginx -t failed — restoring previous certificates and NOT reloading." >&2
  for pair in "${CERT_PAIRS[@]}"; do
    restore_previous "$(pair_prefix "${pair}")"
  done
  exit 1
fi

docker compose --project-directory "${DEPLOY_DIR}" exec -T nginx nginx -s reload
echo "OK: certs synced and nginx reloaded (previous pair kept in ${BACKUP_DIR})"
