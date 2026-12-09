#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Persia Ping — Unified Local & CI Verification Script
# ==============================================================================
# Runs:
#   1. Backend bytecode check, Alembic upgrade/downgrade/upgrade check, unittest, pytest
#   2. Web ESLint, TypeScript typecheck, and pure-TS unit tests
#   3. Flutter static analysis (--no-fatal-infos) and unit/widget tests (when flutter is on PATH)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON_BIN="${PYTHON_BIN:-python3}"

echo "=== [0/3] Environment template parity check ==="
bash "${ROOT_DIR}/scripts/check-env-parity.sh"

echo "=== [1/3] Backend verification ==="
(
  cd "${ROOT_DIR}/backend"
  "${PYTHON_BIN}" -m compileall -q app tests

  TMP_DB="$(mktemp /tmp/persiaping_alembic_XXXXXX.db)"
  trap 'rm -f "${TMP_DB}"' EXIT
  DATABASE_URL="sqlite+aiosqlite:///${TMP_DB}" "${PYTHON_BIN}" -m alembic upgrade head
  DATABASE_URL="sqlite+aiosqlite:///${TMP_DB}" "${PYTHON_BIN}" -m alembic downgrade -1
  DATABASE_URL="sqlite+aiosqlite:///${TMP_DB}" "${PYTHON_BIN}" -m alembic upgrade head

  "${PYTHON_BIN}" -m unittest discover -s tests -p "test_unit_*.py" -v
  "${PYTHON_BIN}" -m pytest -v
)

echo "=== [2/3] Web lint, typecheck & TS unit tests ==="
(
  cd "${ROOT_DIR}"
  npm run lint
  npx tsc --noEmit
  npm test
)

echo "=== [3/3] Flutter analysis & unit/widget tests ==="
if command -v flutter >/dev/null 2>&1; then
  (
    cd "${ROOT_DIR}/flutter_app"
    flutter pub get
    flutter analyze --no-fatal-infos
    flutter test -r expanded
  )
else
  echo "SKIP: flutter binary not found on PATH (run in CI or install Flutter 3.50.2)."
fi

echo "=== All enabled verification suites passed ==="
