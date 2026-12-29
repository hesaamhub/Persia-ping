"""Structural guard for the Android/Dart sources.

This exists because of a real regression: a note block was added to
``flutter_app/android/app/build.gradle.kts`` using ``#`` comments - shell/YAML/Properties
syntax - and ``#`` is not a comment token in Kotlin. The Gradle Kotlin DSL script therefore
failed to *parse*, and Kotlin reports a parse error for the whole script (``Expecting an
element``, ``Expecting ')'``) without ever type-checking it, which masked every other result and
made the release build look like a dependency problem.

CI cannot be the only place that catches this: this test parses the checked-in sources and fails
on any shell-style comment in a Kotlin or Dart file.
"""

from __future__ import annotations

from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
FLUTTER_ROOT = REPO_ROOT / "flutter_app"

SOURCES = {".kt", ".kts", ".dart"}
SKIP_DIRS = {".git", "build", ".gradle", ".dart_tool", "ephemeral", "node_modules", ".idea"}


def _sources() -> list[Path]:
    files: list[Path] = []
    for path in sorted(FLUTTER_ROOT.rglob("*")):
        if not path.is_file() or path.suffix not in SOURCES:
            continue
        if SKIP_DIRS.intersection(part for part in path.relative_to(FLUTTER_ROOT).parts[:-1]):
            continue
        files.append(path)
    return files


CASES = _sources()
assert CASES, "the guard must actually find the Flutter Android sources"


@pytest.mark.parametrize("path", CASES, ids=lambda p: str(p.relative_to(REPO_ROOT)))
def test_no_shell_style_comments_in_kotlin_or_dart(path: Path) -> None:
    offenders: list[str] = []
    for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if line.lstrip().startswith("#"):
            offenders.append(f"{lineno}: {line.strip()[:100]}")
    assert not offenders, (
        f"{path.relative_to(REPO_ROOT)} uses '#' comments, which Kotlin/Dart do not recognise; "
        "the compiler reports a parse error instead of the real problem: " + " | ".join(offenders[:6])
    )


def test_gradle_scripts_import_java_time_rather_than_qualifying_it() -> None:
    """`java` inside a Gradle Kotlin DSL script is the JavaPluginExtension accessor, so a
    qualified `java.time.*` expression does not resolve."""
    gradle = (FLUTTER_ROOT / "android" / "app" / "build.gradle.kts").read_text(encoding="utf-8")
    assert "import java.time" in gradle
    code = "\n".join(
        line
        for line in gradle.splitlines()
        if not line.lstrip().startswith(("//", "*")) and not line.startswith("import java.time")
    )
    assert "java.time." not in code
