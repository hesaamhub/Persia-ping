# Which Flutter client ships?

Short answer: **`flutter_app/`**. It is the only client with a build and release
pipeline, the only one wired to the production API domain, and the only one whose
dependency tree fits inside the Next.js project folder it lives in.

`app/` is **not buildable today** — see the evidence below — and must be treated as
source material to port from, not as a shippable client.

| | `flutter_app/` (ships) | `app/` (reference only) |
| --- | --- | --- |
| Built by CI | ✅ `.github/workflows/build-android-apk.yml` | ❌ no workflow |
| Gradle wrapper (`gradlew`, jar) | ✅ | ❌ missing |
| `settings.gradle.kts`, `build.gradle.kts` | ✅ | ❌ missing (created only for the port) |
| `res/values/styles.xml` + `values-night/` | ✅ | ❌ missing (referenced by the manifest) |
| Localised fonts bundled | ✅ `assets/fonts/*.ttf` | ✅ (same files, now ported) |
| VPN core | ⚠️ `libbox` not bundled; service refuses to report "connected" | ⚠️ reflection bridge, `libbox.aar` not committed |
| Native SPKI pinning | ✅ `network_security_config.xml` + OkHttp `CertificatePinner` | ✅ `network_security_config.xml` (Dart-side layer is a no-op) |
| Signing | CI keystore (`key.properties`) | `PP_KEYSTORE_*` env in `deploy/scripts/build_release_apk.sh` |
| State management | `ChangeNotifier` (`AppController`) | `riverpod` + `go_router` |

## Why `app/` cannot be built

1. `app/android/` contains only `app/build.gradle.kts` and sources — no wrapper, no
   `settings.gradle.kts`, no root build script, so `flutter build apk` has no
   project to build.
2. `app/android/app/src/main/AndroidManifest.xml` references `@style/LaunchTheme`
   and `@style/NormalTheme`, which did not exist. (Stubs were added so the port can
   proceed, but a real build still needs `flutter pub get` + the wrapper jar.)
3. It lives inside the Next.js **App Router** directory, so `app/pubspec.yaml`,
   `app/android/`, `app/assets/` and `app/test/` are all inside the web app's routing
   tree. Anything that walks `app/**` (Next.js, Vercel, ESLint, `tsc`) sees Flutter
   sources in the web project.
4. `deploy/scripts/build_release_apk.sh` builds `app/`, but CI builds `flutter_app/`
   — the two release paths disagreed, which is how the divergence went unnoticed.

## Porting checklist (when you retire `app/`)

Port these, in this order, into `flutter_app/` and delete the source folder:

- [ ] `app/lib/core/network/spki_pinning.dart` — only after making the Dart layer a
      real SPKI digest check (today it returns `cert.der.isNotEmpty`).
- [ ] `app/lib/core/vpn/singbox_config_builder.dart` + `PersiaPingVpnService`
      reflection bridge, once `libbox.aar` is produced by CI.
- [ ] `app/lib/core/security/security_channel.dart` (FLAG_SECURE) and the
      Play Integrity `cloudProjectNumber` wiring.
- [ ] `app/lib/features/**` screens you want over the `flutter_app` controller.
- [ ] Point `deploy/scripts/build_release_apk.sh` at `flutter_app/`.

Until that port lands, **the only supported artifact is the
`flutter_app/` APK produced by CI**.
