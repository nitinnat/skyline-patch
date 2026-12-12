# Sourced by bin/backup and bin/restore: the Compose project they act on and how they reach its database and photos.
# The project is whatever `docker compose` resolves in the repository root (COMPOSE_PROJECT_NAME and COMPOSE_FILE are
# honoured), or the development stack after use_dev_stack.
# shellcheck shell=bash

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
backup_dir=${GARDEN_BACKUP_DIR:-$root/backups}
archive_format=1
compose=(docker compose)

die() {
  echo "$*" >&2
  exit 1
}

use_dev_stack() {
  compose=(docker compose -f "$root/docker-compose.yml" -f "$root/docker-compose.dev.yml")
}

dc() {
  (cd "$root" && "${compose[@]}" "$@")
}

project_name() {
  dc config --format json | jq -r .name
}

sql() {
  dc exec -T -e PGOPTIONS=--client-min-messages=warning postgres psql -U garden -d "${2:-garden}" -v ON_ERROR_STOP=1 -Atqc "$1"
}

# "<alembic revision> <plants> <care log rows>" of one database.
garden_state() {
  sql "SELECT (SELECT version_num FROM alembic_version) || ' ' || (SELECT count(*) FROM plants) || ' ' || (SELECT count(*) FROM care_logs)" "${1:-garden}"
}

photo_files() {
  dc exec -T backend find /data/media -name .incoming -prune -o -type f -print | wc -l | tr -d ' '
}

sha256() {
  shasum -a 256 "$1" | cut -d' ' -f1
}

wait_for_backend() {
  for _ in $(seq 60); do
    if dc exec -T backend python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health', timeout=3)" 2>/dev/null; then
      return
    fi
    sleep 2
  done
  return 1
}
