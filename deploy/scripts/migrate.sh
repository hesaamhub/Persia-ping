#!/usr/bin/env bash
set -euo pipefail

# Run Alembic database migrations explicitly as a one-shot container before starting/restarting backend replicas.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "Running Alembic migrations via docker compose migrate profile..."
docker compose --project-directory "${DEPLOY_DIR}" -f "${DEPLOY_DIR}/docker-compose.yml" --profile migrate run --rm migrate
echo "Database migrations complete."
