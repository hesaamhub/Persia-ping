# Runbook: Android Release Evidence (what must be *proven*, not claimed)

This runbook closes the gap between "the code looks right" and "the shipped APK behaves
right". Every item below is either an **automated gate** that runs in
`.github/workflows/build-android-apk.yml` via
[`flutter_app/scripts/verify-release-apk.sh`](../../flutter_app/scripts/verify-release-apk.sh)
against the signed APK, or a **device test** with a documented procedure that must be run
before a release tag is published.

A release is only "ready" when the automated gate is green **and** the device matrix has
been walked for the release's changes.

---

## 1. Automated gates (run on every signed release build)

| # | Claim | How the build proves it |
|---|-------|-------------------------|
| 1 | Pin set is still valid | `SPKI_PIN_EXPIRATION` parses as an ISO date and is **≥ 180 days in the future**; `build.gradle.kts` additionally refuses to build otherwise |
| 2 | Pins are really in the APK | the packaged resource is located through `aapt2 dump resources` first (AGP renames entries, e.g. `res/8G.xml`; the logical `res/xml/network_security_config.xml` is only a fallback), then `aapt2 dump xmltree --file <resolved>` is parsed: `E: pin-set` present, `expiration` attribute present, **≥ 2** `<pin>` elements, each configured `SPKI_PINS` value found, `API_DOMAIN` covered, `cleartextTrafficPermitted=false` |
| 3 | Release logging is stripped | every `classes*.dex` is disassembled with `dexdump -d` and only **emission** call sites are counted: `Landroid/util/Log;` + either dexdump separator (`.`, `->`) + one of `v/d/i/w/e/wtf/println` followed by the method descriptor (`(` or `:(`). The pattern is **self-tested against built-in probes before the APK is examined**, because a zero count is otherwise indistinguishable from a regex that never matches. A non-zero count fails the build. `Log.getStackTraceString` (okhttp/okio error text) and `Log.isLoggable` (a level query) write nothing to logcat and are deliberately not counted, so a valid APK is not rejected; the surviving reference count is still reported. This proves the signature-scoped `-assumenosideeffects class android.util.Log { v/d/i/w/e/wtf/println }` rule in `proguard-rules.pro` was applied by R8, not just declared |
| 4 | Signed by the real release key | `apksigner verify` passes, **v2 scheme** required, the Android debug certificate is rejected, and the signing certificate SHA-256 digest must equal `ANDROID_KEY_FINGERPRINT_SHA256` when that secret is configured |
| 5 | Tunnel survives backgrounding | compiled `AndroidManifest.xml` contains `FOREGROUND_SERVICE`, an Android 14+ type permission (`FOREGROUND_SERVICE_SPECIAL_USE` or `_SYSTEM_EXEMPTED`), `BIND_VPN_SERVICE`, `android.net.VpnService`, `PersiaVpnService`, `android:foregroundServiceType`, `ACCESS_NETWORK_STATE`, and a referenced `android:networkSecurityConfig` |
| 6 | Core ships for the device | `lib/<abi>/libbox.so` (or `libgo*.so`) exists for every ABI the APK declares, `arm64-v8a` mandatory |
| 7 | keystore is not a placeholder | `packageRelease`/`bundleRelease` abort unless `android/key.properties` resolves to a real keystore (enforced in `android/app/build.gradle.kts`) |
| 8 | The release tag names the commit that was built | `gh release create` is always given `--target "$GITHUB_SHA"`; afterwards the workflow resolves the new tag through the Git API (dereferencing annotated tags) and compares **both** the tag object and the release `targetCommitish` against `$GITHUB_SHA`, failing the job on any drift |

Run the gate locally against a built APK:

```bash
cd flutter_app
BUILD_TOOLS_DIR="$ANDROID_HOME/build-tools/36.0.0" \
EXPECTED_API_DOMAIN="api.<your-domain>" \
ALLOWED_SPKI_PINS="sha256/<primary>,sha256/<backup>" \
SPKI_PIN_EXPIRATION="2030-06-01" \
EXPECTED_KEY_FINGERPRINT="<sha256 hex of the release cert>" \
  scripts/verify-release-apk.sh build/app/outputs/flutter-apk/app-release.apk
```

To confirm the signing identity independently of the APK:

```bash
keytool -list -v -keystore <release>.jks -alias <alias> | grep -A1 'SHA256:'
```

---

### 1.1 Provenance of the published pre-release `android-v1.0.0-b139` (audit record)

The independent review of `794f1e9` confirmed the APK itself passes every check in §1 — pin expiry
`2028-06-01`, config packaged at `res/8G.xml`, 2 SPKI pins, cleartext denied, emission self-test
clean with 45 non-emission `android/util/Log` references remaining (e.g. `getStackTraceString`,
`isLoggable`), v2 signature by a non-debug certificate, typed foreground VPN service, and
`libbox.so` for `arm64-v8a` / `armeabi-v7a` / `x86_64`.

Its **tag does not identify that binary**, though:

| Fact | Value |
|------|-------|
| APK SHA-256 | `7fc21d2651d2c60e20261ab60febf0c6653a4367e0032bc4748185bee2a96789` |
| Signing certificate SHA-256 | `2164f0a37314d5a6ce96c08af5bcd0ab28884693a74f7ffd14e995187782c044` |
| Release notes commit | `b848fa2` (the commit the job built) |
| `git rev-list -n 1 android-v1.0.0-b139` | `3cbc707` (default-branch head — **wrong**) |

Cause: `gh release create <tag>` without `--target` tags the repository default branch. Gate row 8
is the fix, and it is proven on the next build: `android-v1.0.0-b144` was dispatched from `main` at
`30f1518` and **its tag resolves to `30f1518`** (checked both inside the job and with
`git ls-remote origin refs/tags/android-v1.0.0-b144`), it is marked pre-release so `Latest` stayed on
`android-v1.0.0-b74`, and the release body names the same commit.

`b139` was **not** force-repointed (that would silently rewrite history for anyone who already
resolved it) and not deleted: its release notes now carry a provenance warning and point at `b144`.
Delete it only after nobody needs the asset; the SHA-256 above keeps it auditable either way.

### 1.2 Promotion policy (why `Latest` has not moved)

Green CI is **not** sufficient to promote. `Latest` moves only after the §2 device matrix passes on
real hardware. A dispatched build from `main` therefore has to be published with
`publish_channel: prerelease` to stay unpromoted; the default `auto` keeps the historical rule
(a `v*` tag push, or a dispatch on `main`, publishes as `--latest`), so this is an explicit opt-in
for HOLD-period builds. For the landing page use
`https://github.com/hesaamhub/Persia-ping/releases/latest/download/persia-ping-release.apk` only
after promotion. Note that **no such CTA exists yet**: `app/page.tsx` and `components/*.tsx` contain
no APK or GitHub link at all (the only external URLs in the UI are `https://t.me/…` support links),
so publishing means *adding* a download button, not repointing an existing one.

## 2. Device matrix (manual, required before publishing a release tag)

Devices/emulators per release: **Android 8 (API 26), Android 10 (29), Android 12 (31),
Android 13 (33), Android 14 (34), Android 15 (35)**. `minSdk = 24`, `targetSdk = 35`, so
API 26–35 is the supported envelope; Android 8 and 15 are the edges that break silently.

### 2.1 TUN comes up on every supported OS level
1. Install the signed release APK (never a debug build for this test).
2. Select a server, connect, wait for the **connected** state.
3. Verify on device: `adb shell ip addr show` lists a tun interface (usually `tun0`) with
   an address from the sing-box tunnel, and `adb shell dumpsys connectivity | grep -i vpn`
   shows the network as the default.
4. Confirm the exit address really changed: open <https://api.ipify.org> in a browser on
   the device (the app's own verification uses independent echo services, never the
   first-party API which is routed `direct`).

*Expected:* connected on all six OS levels. *Known failure mode:* Android 14/15 reject a
foreground service whose type permission is missing — gate #5 covers the declaration, this
test covers the runtime.

### 2.2 Foreground service survives a network switch (Wi-Fi ↔ cellular)
1. Connect on Wi-Fi.
2. Turn Wi-Fi off (cellular takes over) **without touching the app**; wait 15 s.
3. Repeat in the other direction, then toggle airplane mode on for 30 s and off.
4. Check the notification is still present and the tunnel still carries traffic
   (`adb shell dumpsys activity services com.persiaping.app | grep -i 'PersiaVpnService'`
   must show `isForeground=true`).

*Expected:* the tunnel either keeps working or visibly degrades **and** auto-reconnects; the
app must never claim `connected` while the tunnel carries nothing (verified by the exit-IP
comparison in `ApiClient.verifyTunnelChangedExit`).

### 2.3 Auto-reconnect after the process is killed
1. Connect, then `adb shell am kill com.persiaping.app` (or "Force stop" for the harsher case).
2. Reopen the app.
3. `adb logcat -s PersiaPing:*` must **not** contain app logs (release stripping, gate #3);
   use the in-app state instead.

*Expected:* the tunnel was torn down with the process (Android kills the VpnService), the
app restarts into `disconnected` — **not** a stale `connected` — and the bounded
auto-reconnect (`ReconnectMachine`) re-establishes it when auto-reconnect is on. Confirm the
retry budget is bounded (no infinite dial loop) by watching the phase transitions in the UI.

### 2.4 Payment return after a cold start
1. Start a checkout, complete the payment in the external browser, then **do not** let the
   deep link return: kill the app from recents (or let Android kill it under memory pressure).
2. Reopen the app (cold start, no deep link).

*Expected:* `bootstrap()` reads the stored pending order, polls
`GET /v1/orders/<id>` and settles it — the entitlement refreshes and the pending order is
cleared. If the gateway still reports `pending`, the order must **stay** pending rather than
being dropped. Covered in `flutter_app/test/app_test.dart`
("A paid order is settled on cold start…", "An uncheckable order stays pending…");
repeat the real gateway case once per payment-provider change.

### 2.5 Kill switch and pinning sanity
1. With the tunnel up, disable the network path to the proxy and confirm traffic is blocked
   rather than leaking direct (kill switch on).
2. Confirm a non-pinned TLS server is rejected for the API domain (mitmproxy on the device
   must fail the handshake for `API_DOMAIN` only; other hosts stay untouched).
3. Confirm pinning is **off** in debug builds by design, so this matrix always runs on the
   release artifact.

---

## 3. Pin rotation reminder

Pinning a leaf certificate bricks every client when Let's Encrypt rotates it
(~60–90 days). Keep pinning at the CA/intermediate level with at least two pins and treat
`SPKI_PIN_EXPIRATION` as a scheduled task: rotate before the expiry date baked into the
shipping APKs, not after. See [`tls-renewal.md`](tls-renewal.md) §5 and the root
[`README.md`](../../README.md) rotation procedure.
