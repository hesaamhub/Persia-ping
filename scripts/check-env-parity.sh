#!/usr/bin/env bash
set -euo pipefail

# Verify that root .env.example and deploy/.env.example declare the exact same
# set of environment variable names so the two templates can never drift apart.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT_ENV="${ROOT_DIR}/.env.example"
DEPLOY_ENV="${ROOT_DIR}/deploy/.env.example"

if [[ ! -f "${ROOT_ENV}" ]]; then
  echo "ERROR: Missing ${ROOT_ENV}" >&2
  exit 1
fi
if [[ ! -f "${DEPLOY_ENV}" ]]; then
  echo "ERROR: Missing ${DEPLOY_ENV}" >&2
  exit 1
fi

extract_vars() {
  grep -E '^[A-Z][A-Z0-9_]*=' "$1" | cut -d '=' -f 1 | LC_ALL=C sort -u
}

TMP_ROOT="$(mktemp)"
TMP_DEPLOY="$(mktemp)"
trap 'rm -f "${TMP_ROOT}" "${TMP_DEPLOY}"' EXIT

extract_vars "${ROOT_ENV}" > "${TMP_ROOT}"
extract_vars "${DEPLOY_ENV}" > "${TMP_DEPLOY}"

if ! diff -u "${TMP_ROOT}" "${TMP_DEPLOY}"; then
  echo "ERROR: .env.example and deploy/.env.example declare different environment variables!" >&2
  exit 1
fi

COUNT="$(wc -l < "${TMP_ROOT}" | tr -d ' ')"
echo "OK: .env.example and deploy/.env.example match (${COUNT} variables)."
