#!/usr/bin/env bash
# Shared .env / gpg helpers for the deploy scripts.
# Sourced, never executed. Keeps every script away from `source .env`
# (a value like `SMTP_FROM_NAME=Persia Ping` would be executed as a command)
# and from the gpg-agent requirement (missing on minimal VPS images).

# Load KEY=VALUE pairs from an env file without executing it.
# Usage: env_load_file /path/to/.env [--override]
env_load_file() {
  local file="$1"
  local override="${2:-}"
  [[ -f "$file" ]] || return 0
  local line key value
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*$ ]] && continue
    [[ "$line" == *=* ]] || continue
    key="${line%%=*}"
    value="${line#*=}"
    key="$(printf '%s' "$key" | tr -d '[:space:]')"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    # strip one layer of matching quotes, then unescape for double quotes
    if [[ "$value" == \"*\" && "$value" == *\" ]]; then
      value="${value:1:${#value}-2}"
      value="${value//\\\"/\"}"
      value="${value//\\\$/\$}"
    elif [[ "$value" == \'*\' && "$value" == *\' ]]; then
      value="${value:1:${#value}-2}"
    fi
    if [[ "$override" == "--override" || -z "${!key:-}" ]]; then
      export "$key=$value"
    fi
  done < "$file"
}

# Decide how to run gpg without an agent: prefer a passphrase file, then
# loopback pinentry, then the legacy fd 3 trick.
# Usage: gpg_encrypt <out_file>   (stdin -> file)
#        gpg_decrypt <in_file>    (file -> stdout)
GPGBIN="${GPGBIN:-gpg}"

_gpg_passphrase_args() {
  GPG_PASS_ARGS=()
  if [[ -n "${BACKUP_PASSPHRASE_FILE:-}" && -r "${BACKUP_PASSPHRASE_FILE}" ]]; then
    GPG_PASS_ARGS=(--pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE")
  elif [[ -n "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
    GPG_PASS_ARGS=(--pinentry-mode loopback --passphrase "$BACKUP_ENCRYPTION_PASSPHRASE")
  else
    return 1
  fi
  return 0
}

gpg_encrypt() {
  local out="$1"
  _gpg_passphrase_args || { echo "ERROR: BACKUP_ENCRYPTION_PASSPHRASE (or BACKUP_PASSPHRASE_FILE) is required" >&2; return 1; }
  "$GPGBIN" --batch --quiet --yes --symmetric --cipher-algo AES256 \
    "${GPG_PASS_ARGS[@]}" -o "$out"
}

gpg_decrypt() {
  local in="$1"
  _gpg_passphrase_args || { echo "ERROR: BACKUP_ENCRYPTION_PASSPHRASE (or BACKUP_PASSPHRASE_FILE) is required" >&2; return 1; }
  "$GPGBIN" --batch --quiet --decrypt "${GPG_PASS_ARGS[@]}" "$in"
}

# Resolve the passphrase: env var first, then the documented fallback file.
env_resolve_passphrase() {
  if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" && -r "${BACKUP_PASSPHRASE_FILE:-/root/.persia-ping-backup-pass}" ]]; then
    BACKUP_PASSPHRASE_FILE="${BACKUP_PASSPHRASE_FILE:-/root/.persia-ping-backup-pass}"
    BACKUP_ENCRYPTION_PASSPHRASE="$(tr -d '\r\n' < "$BACKUP_PASSPHRASE_FILE")"
    export BACKUP_ENCRYPTION_PASSPHRASE
  fi
}
