# Sourced by bin/backup, bin/restore and bin/verify-backup: the Compose project they act on and how they reach its database and photos.
# shellcheck shell=bash

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
backup_dir=${GARDEN_BACKUP_DIR:-$root/backups}
archive_format=1
dev_project=garden-dev

die() {
  echo "$*" >&2
  exit 1
}

# Pins every later `docker compose` call to one project by name, so nothing in the shell or .env can move it, then
# checks that the containers and volumes behind that name are the ones expected. With "dev" the project is garden-dev;
# otherwise it is the one `docker compose` resolves in the repository root, the same one `docker compose up` runs.
target_stack() {
  if [[ -n $1 ]]; then
    project=$dev_project
    compose=(docker compose -p "$project" -f "$root/docker-compose.yml" -f "$root/docker-compose.dev.yml")
  else
    game_project
    compose=(docker compose -p "$project")
  fi
  expect_volume postgres /var/lib/postgresql/data postgres_data
  expect_volume backend /data/media media
  echo "Target: Compose project $project, database garden, volumes ${project}_postgres_data and ${project}_media"
}

game_project() {
  project=$(cd "$root" && docker compose config --format json | jq -r .name)
  [[ $project =~ ^[a-z0-9][a-z0-9_-]*$ ]] || die "Refused: the game's Compose project could not be resolved. Nothing was changed."
  [[ $project != "$dev_project" ]] || die "Refused: this shell resolves the game's project to $dev_project. Use --dev for the development stack. Nothing was changed."
}

expect_volume() {
  local volume
  volume=$(mounted_volume "$1" "$2")
  [[ $volume == "${project}_$3" ]] ||
    die "Refused: the $1 container of the Compose project $project should hold the volume ${project}_$3 and holds '${volume:-nothing; is the stack up?}'. Nothing was changed."
}

# The project's own container of a service, running or stopped, never a one-off.
service_container() {
  docker ps -aq --filter "label=com.docker.compose.project=$project" --filter "label=com.docker.compose.service=$1" --filter label=com.docker.compose.oneoff=False | head -n 1
}

# The volume one of the project's services mounts at a path, read from the container itself, running or stopped.
mounted_volume() {
  local container
  container=$(service_container "$1")
  [[ -z $container ]] || docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$2\"}}{{.Name}}{{end}}{{end}}" "$container"
}

dc() {
  (cd "$root" && "${compose[@]}" "$@")
}

# Runs a command in a one-off backend container, which mounts the photos whether the backend is running or not.
in_media() {
  dc run --rm --no-deps -T backend "$@"
}

# Holds a lock for as long as the script runs, so no two of bin/backup and bin/restore act on one project at once. The
# kernel drops it when the script ends, however it ends. It is named after the project in a folder of the user's, not
# in a checkout or under GARDEN_BACKUP_DIR, so runs from two checkouts, or that write their archives to different
# folders, still exclude each other. The folder ignores XDG_STATE_HOME, which cron and launchd would not see. "inherited" takes the one the calling script holds on file descriptor 9, for the
# backups bin/restore runs.
lock_stack() {
  if [[ $1 == inherited ]]; then
    { : >&9; } 2>/dev/null ||
      die "Refused: --pre-restore and --roll-back are only for bin/restore, which runs bin/backup with them. Run bin/backup without them. Nothing was written."
  else
    local locks=$HOME/.local/state/skyline-patch
    mkdir -p "$locks"
    exec 9>>"$locks/$project.lock"
  fi
  perl -MFcntl=:flock -e 'open(LOCK, ">&=9") && flock(LOCK, LOCK_EX | LOCK_NB) or exit 1' 2>/dev/null ||
    die "Refused: another bin/backup or bin/restore is running on $project. Nothing was changed."
}

sql() {
  dc exec -T -e PGOPTIONS=--client-min-messages=warning postgres psql -U garden -d "${2:-garden}" -v ON_ERROR_STOP=1 -Atqc "$1"
}

# Sets revision_now, plants_now and care_logs_now from one database. It fails when the state cannot be read or is not
# a revision and two numbers, so a caller can never take an unreadable garden for an empty one.
read_garden_state() {
  local state shape='^([A-Za-z0-9_]+) ([0-9]+) ([0-9]+)$'
  state=$(sql "SELECT (SELECT version_num FROM alembic_version) || ' ' || (SELECT count(*) FROM plants) || ' ' || (SELECT count(*) FROM care_logs)" "$1") || return 1
  [[ $state =~ $shape ]] || return 1
  revision_now=${BASH_REMATCH[1]} plants_now=${BASH_REMATCH[2]} care_logs_now=${BASH_REMATCH[3]}
}

# Sets photos_now, leaving out the folders a restore works in. Fails the same way as read_garden_state.
read_photo_count() {
  local count
  count=$(dc exec -T backend find /data/media \( -name .incoming -o -name '.outgoing*' \) -prune -o -type f -print | wc -l | tr -d ' ') || return 1
  [[ $count =~ ^[0-9]+$ ]] || return 1
  photos_now=$count
}

# Prints how many photos a media.tar holds. Fails if it cannot be read or holds anything but plain files and folders
# that stay inside it: a link named like a photo would be followed when the game serves it. The names a restore
# works under (.incoming, .outgoing) are refused too, since unpacking one would pass for an unfinished restore.
media_tar_files() {
  in_media python -c '
import sys, tarfile

files = 0
for member in tarfile.open(fileobj=sys.stdin.buffer, mode="r|"):
    parts = [part for part in member.name.split("/") if part not in ("", ".")]
    plain = (member.isreg() or member.isdir()) and not member.name.startswith("/") and ".." not in parts
    if not plain or parts[:1] and parts[0].startswith((".incoming", ".outgoing")):
        sys.exit(f"{member.name} is not a plain file or folder the archive may hold")
    files += member.isreg()
print(files)' <"$1"
}

sha256() {
  shasum -a 256 "$1" | cut -d' ' -f1
}

# Unpacks the archive $1 from bin/backup into the folder $2 and checks its parts, format, checksums, counts and photos.
# Sets revision, plants, care_logs, photos, from and made, or sets archive_problem and fails. Its callers run it in an
# || list, where bash ignores set -e, so every step is checked by hand.
unpack_archive() {
  local members manifest=$2/manifest.json format part expected actual summary packed
  [[ -f $1 ]] || { archive_problem="$1 is not a file"; return 1; }
  members=$(tar -tf "$1" 2>/dev/null | sort | tr '\n' ' ') || { archive_problem="$1 is not a tar archive"; return 1; }
  [[ $members == "garden.dump manifest.json media.tar " ]] ||
    { archive_problem="$1 is not a garden backup (it holds: ${members:-nothing})"; return 1; }
  tar -C "$2" -xf "$1" || { archive_problem="$1 could not be unpacked"; return 1; }
  jq -e 'type == "object"' "$manifest" >/dev/null 2>&1 || { archive_problem="the archive's manifest cannot be read"; return 1; }
  format=$(jq -r .format "$manifest")
  [[ $format == "$archive_format" ]] ||
    { archive_problem="the archive is format $format and this code reads format $archive_format"; return 1; }
  for part in garden.dump media.tar; do
    expected=$(jq -r --arg part "$part" '.sha256[$part]' "$manifest")
    actual=$(sha256 "$2/$part")
    [[ $expected =~ ^[0-9a-f]{64}$ && $actual == "$expected" ]] ||
      { archive_problem="$part does not match its checksum in the manifest, so the archive is damaged"; return 1; }
  done
  summary=$(jq -r '"\(.alembic_revision) \(.counts.plants) \(.counts.care_logs) \(.counts.photo_files) \(.project) \(.created_at)"' "$manifest")
  read -r revision plants care_logs photos from made <<<"$summary"
  [[ $revision =~ ^[A-Za-z0-9_]+$ && $plants =~ ^[0-9]+$ && $care_logs =~ ^[0-9]+$ && $photos =~ ^[0-9]+$ ]] ||
    { archive_problem="the archive's manifest does not give a revision and its counts"; return 1; }
  packed=$(media_tar_files "$2/media.tar") ||
    { archive_problem="the archive's photos hold something that is not a plain file, or cannot be read"; return 1; }
  [[ $packed == "$photos" ]] || { archive_problem="the archive's photos do not match its manifest"; return 1; }
}

# Prints the path of this project's newest nightly archive, or nothing when there is none.
newest_archive() {
  find "$backup_dir" -maxdepth 1 -name "$project-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z.tar" 2>/dev/null |
    sort | tail -n 1
}

# The probe's errors are dropped inside a subshell: a trap that fires during a redirected command runs with the
# redirection in place, and bin/restore's EXIT trap would then say nothing.
backend_healthy() {
  (dc exec -T backend python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health', timeout=3)" 2>/dev/null)
}

# Waits up to two minutes for the backend to answer. A backend that exits is restarted by Docker and never answers, so
# the wait fails as soon as its container has stopped or restarted since the wait began; one that is merely slow to
# start keeps running all along.
wait_for_backend() {
  local container restarts deadline=$((SECONDS + 120))
  container=$(service_container backend) && [[ -n $container ]] || return 1
  restarts=$(docker inspect -f '{{.RestartCount}}' "$container") || return 1
  until backend_healthy; do
    ((SECONDS < deadline)) && [[ $(docker inspect -f '{{.State.Status}} {{.RestartCount}}' "$container") == "running $restarts" ]] ||
      return 1
    sleep 0.5
  done
}
