#!/usr/bin/env bash
# ==============================================================================
# Persia Ping — create a handoff bundle (run on the OLD server)
# ==============================================================================
# Produces ONE file that contains everything needed to rebuild the stack on a
# new host:
#   persia-handoff-<date>.tar.gz
#     deploy/.env                     (all secrets)
#     deploy/certs/*.pem              (TLS, keeps the app's SPKI pins valid)
#     deploy/backups/*.sql.gz.gpg     (encrypted database dump)
#     repo.bundle                     (the git repository, so no GitHub access
#                                      is needed on the new host)
#     MANIFEST.txt                    (commit, versions, checksums)
#
# Usage:
#   ./deploy/scripts/make_handoff.sh                 # fresh DB backup + bundle
#   ./deploy/scripts/make_handoff.sh --skip-backup   # use existing backups
#   ./deploy/scripts/make_handoff.sh --out /root     # choose output directory
# ==============================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_DIR="$(cd "${DEPLOY_DIR}/.." && pwd)"
OUT_DIR="/root"
SKIP_BACKUP=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-backup) SKIP_BACKUP=1; shift ;;
    --out) [[ $# -ge 2 ]] || { echo "ERROR: --out needs a directory" >&2; exit 2; }; OUT_DIR="$2"; shift 2 ;;
    -h|--help) sed -n '2,22p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "ERROR: unknown option: $1" >&2; exit 2 ;;
  esac
done

STAMP="$(date -u +%Y%m%d)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

echo "==> collecting deploy/.env and certs"
[[ -f "${DEPLOY_DIR}/.env" ]] || { echo "ERROR: ${DEPLOY_DIR}/.env missing" >&2; exit 1; }
mkdir -p "${WORK}/deploy/certs" "${WORK}/deploy/backups"
install -m 600 "${DEPLOY_DIR}/.env" "${WORK}/deploy/.env"
shopt -s nullglob
for f in "${DEPLOY_DIR}"/certs/*.pem "${DEPLOY_DIR}"/certs/*.key; do
  install -m 600 "$f" "${WORK}/deploy/certs/"
done
shopt -u nullglob
if [[ -z "$(ls -A "${WORK}/deploy/certs" 2>/dev/null)" ]]; then
  echo "WARNING: no certificates found in ${DEPLOY_DIR}/certs" >&2
fi

echo "==> database backup"
if [[ ${SKIP_BACKUP} -eq 1 ]]; then
  echo "    skipped (--skip-backup)"
else
  ( cd "${DEPLOY_DIR}" && ./scripts/backup_db.sh )
fi
shopt -s nullglob
for f in "${DEPLOY_DIR}"/backups/*.sql.gz.gpg; do
  install -m 600 "$f" "${WORK}/deploy/backups/"
done
shopt -u nullglob
[[ -n "$(ls -A "${WORK}/deploy/backups" 2>/dev/null)" ]] || echo "WARNING: no database backup in the bundle" >&2

echo "==> git bundle (no GitHub access needed on the new host)"
git -C "${REPO_DIR}" bundle create "${WORK}/repo.bundle" --all >/dev/null 2>&1
git -C "${REPO_DIR}" bundle verify "${WORK}/repo.bundle" >/dev/null 2>&1 \
  || { echo "ERROR: git bundle verification failed" >&2; exit 1; }

COMMIT="$(git -C "${REPO_DIR}" rev-parse HEAD)"
{
  echo "created_utc: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "host: $(hostname)"
  echo "commit: ${COMMIT}"
  echo "branch: $(git -C "${REPO_DIR}" rev-parse --abbrev-ref HEAD)"
  echo "docker: $(docker --version 2>/dev/null || echo unknown)"
  echo "compose: $(docker compose version --short 2>/dev/null || echo unknown)"
  echo
  echo "files:"
  ( cd "${WORK}" && find deploy repo.bundle -type f -exec sha256sum {} \; )
} > "${WORK}/MANIFEST.txt"

OUT_FILE="${OUT_DIR}/persia-handoff-${STAMP}.tar.gz"
echo "==> packing ${OUT_FILE}"
tar czf "${OUT_FILE}" -C "${WORK}" deploy repo.bundle MANIFEST.txt
chmod 600 "${OUT_FILE}"

SIZE="$(du -h "${OUT_FILE}" | awk '{print $1}')"
echo
echo "Handoff bundle ready: ${OUT_FILE} (${SIZE})"
echo "  commit: ${COMMIT}"
echo "  contains: deploy/.env, deploy/certs, deploy/backups, repo.bundle, MANIFEST.txt"
echo
echo "Copy it OFF this server now (example):"
echo "  scp root@\$(hostname -I | awk '{print \$1}'):${OUT_FILE} ."
echo
echo "Also copy the backup passphrase file, if it exists:"
echo "  /root/.persia-ping-backup-pass"
echo
echo "On the NEW host:"
echo "  git clone repo.bundle /opt/persiaping-bareremote   # or simply:"
echo "  ./deploy/scripts/migrate_server.sh --bundle ${OUT_FILE} --dry-run"
