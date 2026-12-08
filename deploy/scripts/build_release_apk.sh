#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Persia Ping — Phase 3 Hardened Android Release Build Script
# ==============================================================================
# Required environment variables:
#   API_DOMAIN                         e.g. api.persiaping.example
#   SPKI_PIN_PRIMARY                   base64 SHA-256 SPKI pin of active cert
#   SPKI_PIN_BACKUP                    base64 SHA-256 SPKI pin of backup CA
#   PP_KEYSTORE_PATH                   absolute path to upload/release .jks
#   PP_KEYSTORE_PASSWORD               keystore password
#   PP_KEY_ALIAS                       signing key alias
#   PP_KEY_PASSWORD                    key password
# Optional:
#   PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER  Google Cloud project number (int)
#   SHOW_NO_LOGS_CLAIM                   true|false (default: true)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_DIR="${ROOT_DIR}/flutter_app"
NSC_FILE="${APP_DIR}/android/app/src/release/res/xml/network_security_config.xml"

for var in API_DOMAIN SPKI_PIN_PRIMARY SPKI_PIN_BACKUP PP_KEYSTORE_PATH PP_KEYSTORE_PASSWORD PP_KEY_ALIAS PP_KEY_PASSWORD; do
  if [[ -z "${!var:-}" ]]; then
    echo "ERROR: Required environment variable ${var} is not set." >&2
    exit 1
  fi
done

echo "[1/6] Verifying SPKI pins & Network Security Config (release variant)..."
if grep -qE "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=|BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=|api\.example\.com" "${NSC_FILE}"; then
  echo "ERROR: ${NSC_FILE} still contains placeholder domain or SPKI pins. Replace them before release." >&2
  exit 1
fi

echo "[2/6] Verifying sing-box native core (libbox.aar) presence..."
if ! ls "${APP_DIR}/android/app/libs/"*.aar >/dev/null 2>&1; then
  echo "ERROR: libbox.aar not found in app/android/app/libs/. Bundle compiled sing-box libbox.aar before release." >&2
  exit 1
fi

echo "[3/6] Static security & brand hygiene scan on Flutter client..."
# Branded upstream names / secrets. NOTE: pass the emoji as a literal sequence
# instead of \x escapes -- grep's ERE engine (and BSD grep) never decode \xF0..,
# so the old pattern silently matched nothing and let the Iran flag slip through.
BRAND_PATTERN="echVPN|echclub|marzban|pasarguard|hiddify|X-Api-Key|TETRA98_|PANEL_API_KEY"
if grep -rnE "$BRAND_PATTERN" "${APP_DIR}/lib" >/dev/null 2>&1; then
  echo "ERROR: Forbidden upstream string or secret detected inside ${APP_DIR}/lib!" >&2
  grep -rnE "$BRAND_PATTERN" "${APP_DIR}/lib" >&2 || true
  exit 1
fi

# Built from explicit UTF-8 bytes: bash's $'\\U0001F1EE...' form is not
# portable (it produced a 20-byte string on bash 5.2 and never matched).
IRAN_FLAG=$(printf '\360\237\207\256\360\237\207\267')
if grep -rnF -- "$IRAN_FLAG" "${APP_DIR}/lib" >/dev/null 2>&1; then
  echo "ERROR: Iran flag emoji detected inside ${APP_DIR}/lib (must never be shown)!" >&2
  grep -rnF -- "$IRAN_FLAG" "${APP_DIR}/lib" >&2 || true
  exit 1
fi

echo "[4/6] Running Flutter analyzer and unit tests..."
cd "${APP_DIR}"
flutter pub get
flutter analyze --fatal-warnings
flutter test

DART_DEFINES=(
  "--dart-define=API_DOMAIN=${API_DOMAIN}"
  "--dart-define=SPKI_PIN_PRIMARY=${SPKI_PIN_PRIMARY}"
  "--dart-define=SPKI_PIN_BACKUP=${SPKI_PIN_BACKUP}"
  "--dart-define=SHOW_NO_LOGS_CLAIM=${SHOW_NO_LOGS_CLAIM:-true}"
)
if [[ -n "${PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER:-}" ]]; then
  DART_DEFINES+=("--dart-define=PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER=${PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER}")
fi

echo "[5/6] Building obfuscated Android App Bundle (AAB) & split APKs..."
mkdir -p "${APP_DIR}/build/symbols"
flutter build appbundle --release \
  --obfuscate \
  --split-debug-info="${APP_DIR}/build/symbols" \
  -PAPI_DOMAIN="${API_DOMAIN}" \
  "${DART_DEFINES[@]}"

flutter build apk --release \
  --split-per-abi \
  --obfuscate \
  --split-debug-info="${APP_DIR}/build/symbols" \
  -PAPI_DOMAIN="${API_DOMAIN}" \
  "${DART_DEFINES[@]}"

echo "[6/6] Generating SHA-256 release checksums..."
cd "${APP_DIR}/build/app/outputs"
sha256sum bundle/release/app-release.aab flutter-apk/app-*-release.apk > SHA256SUMS.txt
cat SHA256SUMS.txt
echo "Release build complete. Archive app/build/symbols/ for crash stacktrace de-obfuscation."
