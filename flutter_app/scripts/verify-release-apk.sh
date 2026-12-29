#!/usr/bin/env bash
# =============================================================================
# Persia Ping — release APK / build evidence gate
# =============================================================================
# Turns the release-safety claims into checks that actually run in the build,
# so a release is never published on claims alone.
#
# Checks:
#   1. SPKI pin expiry is a real future date (an expired pin-set silently stops
#      pinning AND bricks pinned clients on rotation).
#   2. The release APK really contains the pins/domain it claims (binary
#      network_security_config.xml is dumped, not trusted from the command line).
#   3. R8 actually stripped android.util.Log from the shipped dex files.
#   4. The APK is signed by the release keystore (not debug, v1+v2 verified),
#      and its signing certificate fingerprint matches EXPECTED_KEY_FINGERPRINT.
#   5. The VPN keeps working when the process is backgrounded or the network
#      changes: persistent foreground service with the VPN service type and the
#      permissions that require it.
#   6. The core is bundled for every ABI the app supports (TUN on Android 8-15
#      is a native code path, so a missing ABI = no VPN for those devices).
#
# Usage:
#   flutter_app/scripts/verify-release-apk.sh <app-release.apk>
#
# Optional environment:
#   EXPECTED_KEY_FINGERPRINT   SHA-256 fingerprint of the release certificate
#   EXPECTED_API_DOMAIN        domain that must appear in the pin-set
#   ALLOWED_SPKI_PINS          comma-separated pins expected inside the APK
#   BUILD_TOOLS_DIR            dir containing aapt2/apksigner (default: $ANDROID_HOME/build-tools/36.0.0)
# =============================================================================
set -euo pipefail

APK="${1:-}"
if [[ -z "${APK}" || ! -f "${APK}" ]]; then
  echo "Usage: $0 <app-release.apk>" >&2
  exit 2
fi

BUILD_TOOLS="${BUILD_TOOLS_DIR:-${ANDROID_HOME:-/opt/android-sdk}/build-tools/36.0.0}"
AAPT2="${BUILD_TOOLS}/aapt2"
APKSIGNER="${BUILD_TOOLS}/apksigner"
WORK="$(mktemp -d)"
trap 'rm -rf "${WORK}"' EXIT

fail() { printf 'FAIL  %s\n' "$*" >&2; exit 1; }
pass() { printf 'PASS  %s\n' "$*"; }
warn() { printf 'WARN  %s\n' "$*"; }
need() { command -v "$1" >/dev/null 2>&1 || fail "$1 not available (set BUILD_TOOLS_DIR)"; }

need unzip
if [[ ! -x "${AAPT2}" ]]; then AAPT2="$(command -v aapt2 || true)"; fi
[[ -n "${AAPT2}" ]] || fail "aapt2 not found under ${BUILD_TOOLS}"

echo "== 1. SPKI pin expiry =="
SPKI_PIN_EXPIRATION="${SPKI_PIN_EXPIRATION:-}"
if [[ -z "${SPKI_PIN_EXPIRATION}" ]]; then
  # No override given: read the default that build.gradle.kts actually compiles in,
  # so this gate validates the value the APK was really built with.
  gradle="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/android/app/build.gradle.kts"
  SPKI_PIN_EXPIRATION="$(grep -oE 'ifEmpty \{ "[0-9]{4}-[0-9]{2}-[0-9]{2}" \}' "${gradle}" 2>/dev/null | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1 || true)"
fi
[[ "${SPKI_PIN_EXPIRATION}" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] \
  || fail "SPKI_PIN_EXPIRATION is not an ISO date (got '${SPKI_PIN_EXPIRATION:-<empty>}')"
expiry_epoch="$(date -u -d "${SPKI_PIN_EXPIRATION} 00:00:00" +%s 2>/dev/null \
  || python3 -c 'import sys,datetime; print(int(datetime.datetime.strptime(sys.argv[1],"%Y-%m-%d").replace(tzinfo=datetime.timezone.utc).timestamp()))' "${SPKI_PIN_EXPIRATION}")"
now_epoch="$(date -u +%s)"
min_epoch=$((now_epoch + 15552000))  # 180 days of remaining pin validity
(( expiry_epoch >= min_epoch )) \
  || fail "SPKI pin set expires on ${SPKI_PIN_EXPIRATION} (< 180 days away) — rotate pins before releasing"
pass "pin expiry ${SPKI_PIN_EXPIRATION} is more than 180 days out"

echo "== 2. pin-set inside the shipped APK =="
# AGP resource shrinking / R8 rename the packaged entry, so the logical path
# res/xml/network_security_config.xml is NOT guaranteed to exist in the archive (a real
# release APK shipped it as res/8G.xml). Dumping the fixed path therefore rejected valid
# APKs. Resolve the actual file name from the resource table first, then dump that.
RESOURCE_PATH=""
RES_DUMP="$("${AAPT2}" dump resources "${APK}" 2>/dev/null || true)"
if [[ -n "${RES_DUMP}" ]]; then
  RESOURCE_PATH="$(awk '
    # aapt2 prints e.g. `resource 0x7f100001 xml/network_security_config`
    # (older builds may prefix the type as `app:xml/...`).
    /resource[[:space:]]/ && /(^|[[:space:]:.])xml\/network_security_config([^a-zA-Z0-9_]|$)/ { found = 1; next }
    found && /\(file\)/ { for (i = 1; i <= NF; i++) if ($i ~ /^res\//) { print $i; exit } }
  ' <<<"${RES_DUMP}")"
fi
if [[ -z "${RESOURCE_PATH}" ]]; then
  # Fall back to the conventional path (debug/unshrunken builds keep it verbatim).
  RESOURCE_PATH="res/xml/network_security_config.xml"
fi
XML="$("${AAPT2}" dump xmltree --file "${RESOURCE_PATH}" "${APK}" 2>/dev/null || true)"
[[ -n "${XML}" ]] || fail "no xml/network_security_config resource found in ${APK} (tried '${RESOURCE_PATH}') — certificate pinning is NOT compiled in"
pass "network security config packaged at ${RESOURCE_PATH}"
grep -qE 'E: pin-set( |$)' <<<"${XML}" || fail "no <pin-set> element in the packaged network security config"
# aapt2 prints attributes as `A: <ns>:expiration(0x...)="..."`, so match loosely.
grep -qE 'A: [^=]*expiration' <<<"${XML}" || fail "packaged <pin-set> has no expiration attribute"
pin_count="$(grep -cE 'E: pin( |$)' <<<"${XML}" || true)"
(( pin_count >= 2 )) || fail "only ${pin_count} SPKI pin(s) packaged — at least 2 are required for rotation"
if [[ -n "${ALLOWED_SPKI_PINS:-}" ]]; then
  IFS=',' read -r -a expected <<< "${ALLOWED_SPKI_PINS}"
  for raw in "${expected[@]}"; do
    pin="${raw// /}"; pin="${pin#sha256/}"
    if [[ -z "${pin}" ]]; then continue; fi
    grep -qF "${pin}" <<<"${XML}" || fail "expected SPKI pin not present in the packaged config"
  done
  pass "all ${#expected[@]} configured SPKI pins are present in the APK"
else
  pass "${pin_count} SPKI pins packaged (ALLOWED_SPKI_PINS not set, exact values not compared)"
fi
if [[ -n "${EXPECTED_API_DOMAIN:-}" ]]; then
  grep -qF "${EXPECTED_API_DOMAIN}" <<<"${XML}" \
    || fail "packaged pin-set does not cover ${EXPECTED_API_DOMAIN}"
  pass "pin-set applies to ${EXPECTED_API_DOMAIN}"
fi
grep -qE 'cleartextTrafficPermitted[^=]*=[[:space:]]*"?false"?' <<<"${XML}" \
  || fail "cleartext traffic is not explicitly denied in the packaged config"
pass "cleartext traffic denied"

echo "== 3. R8 log stripping =="
# Emission methods only. A raw `grep android/util/Log` over the dex counts *every*
# reference to the class, including the ones that write nothing to logcat and that we must
# not strip: Log.getStackTraceString(Throwable) (used by okhttp/okio and the Google
# integrity SDK to build exception text) and Log.isLoggable(String,int) (a level query).
# Treating those as leaks was a false negative that rejected a correctly stripped APK, so
# the gate disassembles and matches call sites of the emission methods enumerated in
# proguard-rules.pro.
DEXDUMP="${BUILD_TOOLS}/dexdump"
if [[ ! -x "${DEXDUMP}" ]]; then DEXDUMP="$(command -v dexdump || true)"; fi
[[ -n "${DEXDUMP}" ]] || fail "dexdump not found under ${BUILD_TOOLS} — the gate needs it to tell Log emission calls apart from harmless references (set BUILD_TOOLS_DIR)"
unzip -o -q "${APK}" 'classes*.dex' -d "${WORK}/dex"
# dexdump renders a call site as `Landroid/util/Log;.e:(...)`; other build-tools render the
# member separator as `->`. Both are accepted. The method name must be followed by the method
# descriptor ('(' directly, or ':(...)' through the colon), which is what keeps isLoggable
# (starts with 'i'), getStackTraceString (starts with 'g') and any field read such as
# `Landroid/util/Log;.v:Ljava/lang/Integer;` out of the emission count.
EMISSION='Landroid/util/Log;[[:space:]]*[.>-]*[[:space:]]*(println|wtf|v|d|i|w|e)[[:space:]]*:?[(]'

# Positive/negative control for the pattern itself. This check asserts a COUNT OF ZERO, so a
# pattern that silently matches nothing would turn the whole section into a permanent PASS -
# the exact failure mode the fixed resource path had. Fail loudly instead of reporting a
# clean build we did not actually verify.
while IFS= read -r probe; do
  grep -Eq "${EMISSION}" <<<"${probe}" \
    || fail "internal error: the log-emission pattern matches no known call site, so this gate \
would report a false PASS. Offending probe: ${probe}"
done <<'PROBES'
00118: |(0012) 7120 0e00 0000 | invoke-static {v0, v1}, Landroid/util/Log;.e:(Ljava/lang/String;Ljava/lang/String;)I
00118: |(0012) 7120 0e00 0000 | invoke-static {v0, v1}, Landroid/util/Log;->d:(Ljava/lang/String;Ljava/lang/String;)I
PROBES
while IFS= read -r probe; do
  if grep -Eq "${EMISSION}" <<<"${probe}"; then
    fail "internal error: the log-emission pattern over-matches a reference that writes nothing \
to logcat, so valid APKs would be rejected: ${probe}"
  fi
done <<'DECOYS'
000c: |(0006) 7110 3a00 0000 | invoke-static {v0}, Landroid/util/Log;.getStackTraceString:(Ljava/lang/Throwable;)Ljava/lang/String;
0010: |(0008) 7120 3b00 0000 | invoke-static {v0, v1}, Landroid/util/Log;.isLoggable:(Ljava/lang/String;I)Z
0014: |(000a) 5401 3c00 | iget-object v1, Landroid/util/Log;.v:Ljava/lang/Integer;
DECOYS
pass "emission pattern self-test: matches Log.v/d/i/w/e/wtf/println call sites, ignores getStackTraceString/isLoggable/field reads"
emissions=0
kept_refs=0
for dex in "${WORK}"/dex/classes*.dex; do
  dis="$("${DEXDUMP}" -d "${dex}" 2>/dev/null || true)"
  [[ -n "${dis}" ]] || fail "dexdump produced no disassembly for ${dex}"
  e="$(grep -Ec "${EMISSION}" <<<"${dis}" || true)"
  emissions=$((emissions + e))
  # Report (never fail on) the references that legitimately survive.
  kept_refs=$((kept_refs + $(grep -c 'android/util/Log;' <<<"${dis}" || true)))
done
if [[ "${emissions}" -gt 0 ]]; then
  fail "android.util.Log emission calls (v/d/i/w/e/wtf/println) survive in the release dex (${emissions}) — -assumenosideeffects did not strip logging"
fi
pass "no Log.v/d/i/w/e/wtf/println call sites in any classes*.dex (R8 stripped logging; ${kept_refs} non-emission Log references remain, e.g. getStackTraceString/isLoggable)"

echo "== 4. signature identity =="
[[ -x "${APKSIGNER}" ]] || APKSIGNER="$(command -v apksigner || true)"
[[ -n "${APKSIGNER}" && -x "${APKSIGNER}" ]] || fail "apksigner not found under ${BUILD_TOOLS}"
"${APKSIGNER}" verify --verbose "${APK}" >/dev/null || fail "apksigner verification failed"
schemes="$("${APKSIGNER}" verify --verbose "${APK}" 2>/dev/null || true)"
grep -qiE 'Verified using v2 scheme.*: *true' <<<"${schemes}" \
  || fail "APK is not signed with APK Signature Scheme v2 (output: ${schemes:-<empty>})"
cert_dump="$("${APKSIGNER}" verify --print-certs "${APK}" 2>/dev/null)"
if grep -qi 'Android development key\|androiddebugkey' <<<"${cert_dump}"; then
  fail "APK is signed with the Android debug key — release signing was not applied"
fi
if [[ -n "${EXPECTED_KEY_FINGERPRINT:-}" ]]; then
  actual="$(grep -m1 'SHA-256 digest' <<<"${cert_dump}" | awk '{print $NF}' | tr -d ':' | tr '[:lower:]' '[:upper:]')"
  want="$(printf '%s' "${EXPECTED_KEY_FINGERPRINT}" | tr -d ': \n' | tr '[:lower:]' '[:upper:]')"
  [[ "${actual}" == "${want}" ]] || fail "signing fingerprint ${actual} != expected ${want}"
  pass "signed by the expected release certificate (${actual:0:12}...)"
else
  pass "v1/v2 signature valid, non-debug certificate (EXPECTED_KEY_FINGERPRINT not set)"
fi

echo "== 5. VPN survives backgrounding and network changes =="
MANIFEST="$("${AAPT2}" dump xmltree --file AndroidManifest.xml "${APK}" 2>/dev/null)"
[[ -n "${MANIFEST}" ]] || fail "could not dump AndroidManifest.xml from ${APK}"
# aapt2 prints attributes as A: android:name(0x...)="value"; match the values.
require_manifest() {
  local needle="$1" message="$2"
  if ! grep -qF "${needle}" <<<"${MANIFEST}"; then fail "${message}"; fi
}
require_manifest 'android.permission.FOREGROUND_SERVICE' \
  "FOREGROUND_SERVICE permission missing — Android may kill the tunnel in the background"
# Android 14+ refuses a foreground service whose type permission is not declared.
if ! grep -qF 'android.permission.FOREGROUND_SERVICE_SPECIAL_USE' <<<"${MANIFEST}" \
   && ! grep -qF 'android.permission.FOREGROUND_SERVICE_SYSTEM_EXEMPTED' <<<"${MANIFEST}"; then
  fail "no Android 14+ foreground-service-type permission (SPECIAL_USE or SYSTEM_EXEMPTED) declared"
fi
require_manifest 'android.permission.BIND_VPN_SERVICE' \
  "BIND_VPN_SERVICE missing — the tunnel service cannot be bound by the platform"
require_manifest 'android.net.VpnService' \
  "no service declares the android.net.VpnService action"
require_manifest 'PersiaVpnService' \
  "PersiaVpnService is not present in the release manifest"
require_manifest 'android:foregroundServiceType' \
  "the VPN service has no android:foregroundServiceType — it is not eligible to run while backgrounded"
require_manifest 'android.permission.ACCESS_NETWORK_STATE' \
  "ACCESS_NETWORK_STATE missing — the app cannot observe a network switch to rebuild the tunnel"
require_manifest 'android:networkSecurityConfig' \
  "android:networkSecurityConfig is not referenced by the release manifest"
if ! grep -qE 'android:allowBackup[^=]*=[[:space:]]*false' <<<"${MANIFEST}"; then
  warn "android:allowBackup is not explicitly false in the compiled manifest"
fi
if ! grep -qE 'android:usesCleartextTraffic[^=]*=[[:space:]]*false' <<<"${MANIFEST}"; then
  warn "android:usesCleartextTraffic is not explicitly false in the compiled manifest"
fi
pass "VPN service is a bound, typed foreground service and network changes are observable"

echo "== 6. bundled native core per ABI =="
abis=()
while read -r abi; do
  [[ -n "${abi}" ]] && abis+=("${abi}")
done < <(unzip -Z1 "${APK}" 'lib/*/libbox.so' 'lib/*/libgo*.so' 2>/dev/null \
  | sed -E 's#^lib/([^/]+)/.*#\1#' | sort -u)
(( ${#abis[@]} >= 1 )) || fail "no sing-box/libbox native library bundled — the tunnel cannot start at all"
for abi in "${abis[@]}"; do pass "bundled core for ${abi}"; done
# arm64-v8a is mandatory: every phone on a supported Android version is arm64, and
# x86_64 matters for the emulator matrix used in release QA.
for required in arm64-v8a x86_64; do
  if ! grep -qx "${required}" <<<"$(printf '%s\n' "${abis[@]}")"; then
    if [[ "${required}" == "arm64-v8a" ]]; then
      fail "missing ${required} core — every modern phone (Android 7+ arm64) would have no TUN"
    else
      warn "${required} core not bundled — emulator QA devices cannot run the tunnel"
    fi
  fi
done

printf '\nAll release-evidence checks passed for %s\n' "${APK}"
