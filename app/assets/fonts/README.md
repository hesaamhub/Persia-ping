# Local Bundled Fonts (No Remote Assets)

Persia Ping bundles **Vazirmatn** (Persian) and **Inter** (English) locally inside the APK so the app never fetches remote font files.

Place the following `.ttf` files in this directory before running `flutter build apk` / `flutter build appbundle`:

- `Vazirmatn-Regular.ttf`
- `Vazirmatn-Medium.ttf`
- `Vazirmatn-SemiBold.ttf`
- `Vazirmatn-Bold.ttf`
- `Inter-Regular.ttf`
- `Inter-Medium.ttf`
- `Inter-SemiBold.ttf`
- `Inter-Bold.ttf`

Official sources:
- Vazirmatn: https://github.com/rastikerdar/vazirmatn/releases
- Inter: https://github.com/rsms/inter/releases
