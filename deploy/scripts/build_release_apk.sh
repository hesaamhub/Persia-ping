#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Persia Ping — Hardened Android Release Build Script
# ==============================================================================
# Required environment variables:
#   API_BASE_URL                       e.g. https://api.persiaping.example
#   GOOGLE_WEB_CLIENT_ID               Google OAuth web client ID
#   SPKI_PINS                          comma-separated base64 SHA-256 SPKI pins (>= 2)
#   PP_KEYSTORE_PATH                   absolute path to upload/release .jks
#   PP_KEYSTORE_PASSWORD               keystore password
#   PP_KEY_ALIAS                       signing key alias
#   PP_KEY_PASSWORD                    key password
# Optional:
#   SPKI_PIN_EXPIRATION                ISO date YYYY-MM-DD (default: 2028-06-01)
#   PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER  Google Cloud project number (int)
#   SHOW_NO_LOGS_CLAIM                   true|false (default: true)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
APP_DIR="${ROOT_DIR}/flutter_app"
KEY_PROPS="${APP_DIR}/android/key.properties"

cleanup() {
  rm -f "${KEY_PROPS}"
}
trap cleanup EXIT

for var in API_BASE_URL GOOGLE_WEB_CLIENT_ID SPKI_PINS PP_KEYSTORE_PATH PP_KEYSTORE_PASSWORD PP_KEY_ALIAS PP_KEY_PASSWORD; do
  if [[ -z "${!var:-}" ]]; then
    echo "ERROR: Required environment variable ${var} is not set." >&2
    exit 1
  fi
done

if [[ ! -f "${PP_KEYSTORE_PATH}" ]]; then
  echo "ERROR: Keystore file not found at ${PP_KEYSTORE_PATH}." >&2
  exit 1
fi

echo "[1/6] Validating API_BASE_URL, GOOGLE_WEB_CLIENT_ID and SPKI_PINS..."
API_DOMAIN="$(python3 -c 'import sys, urllib.parse; u=urllib.parse.urlparse(sys.argv[1]); print(u.hostname or "")' "${API_BASE_URL}")"
if [[ "${API_BASE_URL}" != https://* || -z "${API_DOMAIN}" || "${API_DOMAIN}" == *"example"* || "${API_DOMAIN}" == *"localhost"* ]]; then
  echo "ERROR: API_BASE_URL must be a production HTTPS URL." >&2
  exit 1
fi
if [[ "${GOOGLE_WEB_CLIENT_ID}" != *.apps.googleusercontent.com ]]; then
  echo "ERROR: GOOGLE_WEB_CLIENT_ID does not look like a Google OAuth web client ID." >&2
  exit 1
fi

IFS=',' read -r -a PIN_ARRAY <<< "${SPKI_PINS}"
VALID_PINS=0
for raw_pin in "${PIN_ARRAY[@]}"; do
  pin="$(echo "${raw_pin}" | tr -d '[:space:]')"
  pin="${pin#sha256/}"
  if [[ -z "${pin}" ]]; then
    continue
  fi
  if [[ "${pin}" == "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" || "${pin}" == "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=" ]]; then
    echo "ERROR: SPKI_PINS contains a placeholder pin." >&2
    exit 1
  fi
  if [[ ! "${pin}" =~ ^[A-Za-z0-9+/]{43}=$ ]]; then
    echo "ERROR: Invalid base64 SHA-256 SPKI pin format: '${pin}'." >&2
    exit 1
  fi
  VALID_PINS=$((VALID_PINS + 1))
done
if (( VALID_PINS < 2 )); then
  echo "ERROR: SPKI_PINS must contain at least 2 pins (primary + backup), found ${VALID_PINS}." >&2
  exit 1
fi

echo "[2/6] Verifying sing-box native core (libbox.aar) presence..."
if ! ls "${APP_DIR}/android/app/libs/"*.aar >/dev/null 2>&1; then
  echo "ERROR: libbox.aar not found in flutter_app/android/app/libs/. Bundle compiled sing-box libbox.aar before release." >&2
  exit 1
fi

echo "[3/6] Static security & brand hygiene scan on Flutter client..."
if grep -rnE "echVPN|X-Api-Key|TETRA98_|PANEL_API_KEY|api\.echshop\.dpdns\.org|AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" "${APP_DIR}/lib" "${APP_DIR}/android/app/src" >/dev/null 2>&1; then
  echo "ERROR: Forbidden upstream string, hardcoded domain, placeholder pin, or secret detected inside flutter_app!" >&2
  exit 1
fi

echo "[4/6] Running Flutter analyzer and unit tests..."
(
  cd "${APP_DIR}"
  flutter pub get
  flutter analyze --fatal-infos
  flutter test
)

cat > "${KEY_PROPS}" <<EOF
storeFile=${PP_KEYSTORE_PATH}
storePassword=${PP_KEYSTORE_PASSWORD}
keyAlias=${PP_KEY_ALIAS}
keyPassword=${PP_KEY_PASSWORD}
EOF
chmod 600 "${KEY_PROPS}"

SPKI_PIN_EXPIRATION="${SPKI_PIN_EXPIRATION:-2028-06-01}"
DART_DEFINES=(
  "--dart-define=API_BASE_URL=${API_BASE_URL%/}"
  "--dart-define=GOOGLE_WEB_CLIENT_ID=${GOOGLE_WEB_CLIENT_ID}"
  "--dart-define=SPKI_PINS=${SPKI_PINS}"
  "--dart-define=SPKI_PIN_EXPIRATION=${SPKI_PIN_EXPIRATION}"
  "--dart-define=SHOW_NO_LOGS_CLAIM=${SHOW_NO_LOGS_CLAIM:-true}"
)
if [[ -n "${PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER:-}" ]]; then
  DART_DEFINES+=("--dart-define=PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER=${PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER}")
fi

echo "[5/6] Building obfuscated Android App Bundle (AAB) & split APKs..."
mkdir -p "${APP_DIR}/build/symbols"
(
  cd "${APP_DIR}"
  flutter build appbundle --release \
    --obfuscate \
    --split-debug-info="${APP_DIR}/build/symbols" \
    -PAPI_DOMAIN="${API_DOMAIN}" \
    -PSPKI_PINS="${SPKI_PINS}" \
    -PSPKI_PIN_EXPIRATION="${SPKI_PIN_EXPIRATION}" \
    "${DART_DEFINES[@]}"

  flutter build apk --release \
    --split-per-abi \
    --obfuscate \
    --split-debug-info="${APP_DIR}/build/symbols" \
    -PAPI_DOMAIN="${API_DOMAIN}" \
    -PSPKI_PINS="${SPKI_PINS}" \
    -PSPKI_PIN_EXPIRATION="${SPKI_PIN_EXPIRATION}" \
    "${DART_DEFINES[@]}"
)

echo "[6/6] Generating SHA-256 release checksums..."
(
  cd "${APP_DIR}/build/app/outputs"
  sha256sum bundle/release/app-release.aab flutter-apk/app-*-release.apk > SHA256SUMS.txt
  cat SHA256SUMS.txt
)
echo "Release build complete. Archive flutter_app/build/symbols/ for crash stacktrace de-obfuscation."
