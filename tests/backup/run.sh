#!/usr/bin/env bash
# Rehearses bin/backup and bin/restore end to end on a throwaway Compose project with its own volumes: a full round
# trip, then each refusal. It wipes that project's garden, so it only ever runs on a project whose name ends in
# "-test", and it writes archives to a temporary folder. It stops the containers it started and leaves the volumes.
set -euo pipefail

export COMPOSE_PROJECT_NAME=${BACKUP_TEST_PROJECT:-skyline-backup-test}
[[ $COMPOSE_PROJECT_NAME == *-test ]] || {
  echo "Refusing to rehearse on $COMPOSE_PROJECT_NAME: the project name must end in -test." >&2
  exit 1
}
# shellcheck source=bin/garden-stack.sh
source "$(dirname "${BASH_SOURCE[0]}")/../../bin/garden-stack.sh"
export COMPOSE_FILE=$root/docker-compose.yml:$root/tests/backup/compose.yml
GARDEN_BACKUP_DIR=$(mktemp -d)
export GARDEN_BACKUP_DIR
backup_dir=$GARDEN_BACKUP_DIR
work=$(mktemp -d)
trap 'dc stop backend postgres; rm -rf "$work" "$backup_dir"' EXIT
[[ $(project_name) == "$COMPOSE_PROJECT_NAME" ]]

step() {
  echo
  echo "== $*"
}

fail() {
  die "FAILED: $*"
}

wipe() {
  dc stop backend
  sql "DROP DATABASE garden WITH (FORCE)" postgres
  sql "CREATE DATABASE garden" postgres
  dc run --rm --no-deps -T backend find /data/media -mindepth 1 -delete
  dc start backend
  wait_for_backend
}

# Every row of every table and a checksum of every photo.
snapshot() {
  sql "SELECT format('SELECT %L, t::text FROM %I t ORDER BY 2;', tablename, tablename) FROM pg_tables WHERE schemaname = 'public' ORDER BY 1" |
    dc exec -T postgres psql -U garden -d garden -v ON_ERROR_STOP=1 -Atq
  dc exec -T backend sh -c 'cd /data/media && find . -type f | sort | xargs -r sha256sum'
}

archives() {
  find "$backup_dir" -type f | sort
}

add_photo() {
  head -c 4096 /dev/urandom >"$work/$1"
  dc exec -T backend sh -c "cat >/data/media/$1" <"$work/$1"
  sql "INSERT INTO care_logs (garden_id, pot_id, action, note, photo_path, created_at)
       SELECT area.garden_id, pot.id, 'looked_ok', 'rehearsal', '$1', now() FROM pots pot JOIN areas area ON area.id = pot.area_id ORDER BY pot.id LIMIT 1"
}

# Repacks an archive with one part changed by the given command, which runs in the unpacked folder.
tampered() {
  local source=$1 name=$2
  shift 2
  rm -rf "$work/unpacked"
  mkdir "$work/unpacked"
  tar -C "$work/unpacked" -xf "$source"
  (cd "$work/unpacked" && "$@")
  tar -C "$work/unpacked" -cf "$work/$name" manifest.json garden.dump media.tar
  echo "$work/$name"
}

set_manifest() {
  jq "$1" manifest.json >manifest.new
  mv manifest.new manifest.json
}

# bin/restore must exit non-zero with the given words, and leave the garden and the backup folder as they were.
expect_refusal() {
  local words=$1 before after output listing
  shift
  before=$(snapshot)
  listing=$(archives)
  if output=$("$root/bin/restore" "$@" 2>&1); then
    fail "restore $* succeeded: $output"
  fi
  echo "$output"
  [[ $output == *"$words"* ]] || fail "restore $* did not say '$words'"
  after=$(snapshot)
  [[ $before == "$after" ]] || fail "restore $* changed the garden"
  [[ $listing == "$(archives)" ]] || fail "restore $* wrote or removed an archive"
}

step "Start the throwaway stack $COMPOSE_PROJECT_NAME and empty its garden"
dc up -d --build --wait postgres backend
wipe

step "Seed a garden with plants, a care log row and a photo"
dc exec -T backend poetry run python -m app.dev.seed
photo=0123456789abcdef0123456789abcdef.jpg
add_photo "$photo"
seeded=$(snapshot)
[[ $seeded == *Rosemary* && $seeded == *"$photo"* ]] || fail "the snapshot does not show the seeded garden"
read -r head plants care_logs <<<"$(garden_state)"
((plants > 0 && care_logs == 1)) || fail "the seed made $plants plants and $care_logs care log rows"

step "Back up"
"$root/bin/backup"
archive=$(archives)
[[ -n $(find "$archive" -perm 600) ]] || fail "$archive is not readable by its owner only"
[[ -n $(find "$backup_dir" -maxdepth 0 -perm 700) ]] || fail "$backup_dir is not readable by its owner only"
tar -C "$work" -xf "$archive" manifest.json
[[ $(jq -c '[.format, .alembic_revision, .counts.plants, .counts.care_logs, .counts.photo_files]' "$work/manifest.json") == "[1,\"$head\",$plants,1,1]" ]] ||
  fail "the manifest does not match the garden: $(cat "$work/manifest.json")"

step "Restore into an emptied garden and compare every row and photo"
wipe
[[ $(garden_state) == "$head 0 0" && $(photo_files) == 0 ]] || fail "the wipe left something behind"
"$root/bin/restore" "$archive"
[[ $(snapshot) == "$seeded" ]] || fail "the restored garden differs from the one backed up"
dc exec -T backend cat "/data/media/$photo" | cmp - "$work/$photo" || fail "the restored photo differs"
[[ $(sql "SELECT count(*) FROM pg_database WHERE datname IN ('garden_incoming', 'garden_outgoing')" postgres) == 0 ]] || fail "a working database was left behind"

step "A garden that holds anything is refused"
expect_refusal "Pass --replace" "$archive"

step "A damaged or foreign archive is refused before anything else, even with --replace"
expect_refusal "revision 9999, which this code (at revision $head) does not know" --replace \
  "$(tampered "$archive" newer.tar set_manifest '.alembic_revision = "9999"')"
expect_refusal "garden.dump does not match its checksum" --replace \
  "$(tampered "$archive" damaged.tar sh -c 'echo damage >>garden.dump')"
expect_refusal "media.tar does not match its checksum" --replace \
  "$(tampered "$archive" photos.tar sh -c 'echo damage >>media.tar')"
expect_refusal "format 2 and this code reads format 1" --replace \
  "$(tampered "$archive" format.tar set_manifest '.format = 2')"
echo "not an archive" >"$work/notes.tar"
expect_refusal "not a tar archive" --replace "$work/notes.tar"
tar -C "$root" -cf "$work/other.tar" README.md
expect_refusal "not a garden backup" --replace "$work/other.tar"

step "--replace backs up the garden it overwrites, then restores"
add_photo fedcba9876543210fedcba9876543210.jpg
"$root/bin/restore" --replace "$archive"
[[ $(snapshot) == "$seeded" ]] || fail "the replaced garden differs from the one backed up"
safety=$(find "$backup_dir" -name "$COMPOSE_PROJECT_NAME-pre-restore-*.tar" -perm 600)
[[ -n $safety ]] || fail "no backup was taken before replacing"
tar -C "$work" -xf "$safety" manifest.json
[[ $(jq -c '[.counts.care_logs, .counts.photo_files]' "$work/manifest.json") == "[2,2]" ]] || fail "the backup taken before replacing is not of the replaced garden"

step "An older archive is brought up to date by the backend's start-up migration"
dc exec -T backend poetry run alembic downgrade -1
older=$(sql "SELECT version_num FROM alembic_version")
[[ $older != "$head" ]]
sleep 1
"$root/bin/backup"
old_archive=$(find "$backup_dir" -newer "$safety" -name "$COMPOSE_PROJECT_NAME-2*.tar")
wipe
"$root/bin/restore" "$old_archive"
[[ $(garden_state) == "$head $plants 1" ]] || fail "the older archive was not migrated: $(garden_state)"

step "Backups delete nothing without --keep, and --keep 2 leaves the newest two"
sleep 1
"$root/bin/backup"
[[ $(find "$backup_dir" -name "$COMPOSE_PROJECT_NAME-2*.tar" | wc -l) -eq 3 ]] || fail "expected three archives"
sleep 1
"$root/bin/backup" --keep 2
kept=$(find "$backup_dir" -name "$COMPOSE_PROJECT_NAME-2*.tar" | sort)
[[ $(wc -l <<<"$kept") -eq 2 && $kept != *"$archive"* && $kept != *"$old_archive"* ]] || fail "--keep 2 left: $kept"
[[ -f $safety ]] || fail "--keep deleted the backup taken before replacing"

echo
echo "The rehearsal passed on $COMPOSE_PROJECT_NAME. Its volumes are left in place: $(docker volume ls -q --filter "label=com.docker.compose.project=$COMPOSE_PROJECT_NAME" | tr '\n' ' ')"
