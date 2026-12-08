# Bundled fonts (no runtime downloads)

Persia Ping ships its fonts **inside the APK**. Nothing is fetched from Google Fonts
at runtime: the app has to render correctly on the censored/flaky networks it exists
for, and a runtime font fetch silently degrades to fallback glyphs (or invisible
text) when it fails.

`flutter_app/pubspec.yaml` declares these files; the Android release build fails if any of
them is missing.

| File | Family | Weight | Source |
| --- | --- | --- | --- |
| `Vazirmatn-Regular.ttf` | Vazirmatn | 400 | rastikerdar/vazirmatn **v33.003**, `fonts/ttf/` |
| `Vazirmatn-Medium.ttf` | Vazirmatn | 500 | same |
| `Vazirmatn-SemiBold.ttf` | Vazirmatn | 600 | same |
| `Vazirmatn-Bold.ttf` | Vazirmatn | 700 | same |
| `Inter-Regular.ttf` | Inter | 400 | rsms/inter **v4.1**, `docs/font-files/InterVariable.ttf` |
| `Inter-Medium.ttf` | Inter | 500 | same, weight-instanced |
| `Inter-SemiBold.ttf` | Inter | 600 | same, weight-instanced |
| `Inter-Bold.ttf` | Inter | 700 | same, weight-instanced |

Licences:

- Vazirmatn — SIL Open Font License 1.1, see `Vazirmatn-OFL.txt`.
- Inter — SIL Open Font License 1.1, see `Inter-LICENSE.txt`.

## Regenerating the static Inter weights

`rsms/inter` only publishes a variable TTF, so the four static weights above are
instanced from it (keeps the APK small and avoids runtime variation support gaps on
API 24–28):

```bash
python3 -m pip install fonttools
python3 - <<'PY'
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SRC = "InterVariable.ttf"
for weight, name in [(400, "Regular"), (500, "Medium"), (600, "SemiBold"), (700, "Bold")]:
    font = instancer.instantiateVariableFont(TTFont(SRC), {"wght": weight}, updateFontNames=True)
    font["OS/2"].usWeightClass = weight
    font.save(f"Inter-{name}.ttf")
PY
```

Verify the result with:

```bash
python3 -c "
from fontTools.ttLib import TTFont
for p in ['Inter-Regular.ttf','Inter-Bold.ttf']:
    f=TTFont(p); print(p, f['OS/2'].usWeightClass, len(f.getGlyphOrder()))
"
```
