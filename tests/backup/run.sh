#!/usr/bin/env bash
# Rehearses bin/backup and bin/restore end to end on a throwaway Compose project with its own volumes: a full round
# trip, each refusal, and a restore that fails after the swap. It wipes that project's garden, so it only ever runs on
# a project whose name ends in "-test", and it writes archives to a temporary folder. It stops the containers it
# started and leaves the volumes. After the first three steps, every step starts and ends on the seeded garden.
set -euo pipefail

export COMPOSE_PROJECT_NAME=${BACKUP_TEST_PROJECT:-skyline-backup-test}
[[ $COMPOSE_PROJECT_NAME == *-test ]] || {
  echo "Refusing to rehearse on $COMPOSE_PROJECT_NAME: the project name must end in -test." >&2
  exit 1
}
# shellcheck source=bin/garden-stack.sh
source "$(dirname "${BASH_SOURCE[0]}")/../../bin/garden-stack.sh"
export COMPOSE_FILE=$root/docker-compose.yml:$root/tests/backup/compose.yml
scratch=$(mktemp -d)
export GARDEN_BACKUP_DIR=$scratch/backups
backup_dir=$GARDEN_BACKUP_DIR
project=$COMPOSE_PROJECT_NAME
compose=(docker compose -p "$project")
work=$(mktemp -d)
# bash 3.2 exits 0 from an unset variable once an EXIT trap is set, so passing is said outright, never assumed.
passed=""
trap 'dc stop backend postgres; rm -rf "$work" "$scratch"; [[ -n $passed ]] || exit 1' EXIT

step() {
  echo
  echo "== $*"
}

fail() {
  die "FAILED: $*"
}

wipe() {
  dc stop backend
  sql "DROP DATABASE IF EXISTS garden_incoming WITH (FORCE)" postgres
  sql "DROP DATABASE IF EXISTS garden_outgoing WITH (FORCE)" postgres
  sql "DROP DATABASE garden WITH (FORCE)" postgres
  sql "CREATE DATABASE garden" postgres
  dc run --rm --no-deps -T backend find /data/media -mindepth 1 -delete
  dc start backend
  wait_for_backend
}

# Every row of every table, a checksum of every photo, and anything a restore left lying about.
snapshot() {
  sql "SELECT format('SELECT %L, t::text FROM %I t ORDER BY 2;', tablename, tablename) FROM pg_tables WHERE schemaname = 'public' ORDER BY 1" |
    dc exec -T postgres psql -U garden -d garden -v ON_ERROR_STOP=1 -Atq
  dc exec -T backend sh -c 'cd /data/media && find . -type f | sort | xargs -r sha256sum && find . -mindepth 1 -type d | sort'
  sql "SELECT datname FROM pg_database WHERE datname LIKE 'garden%' ORDER BY 1" postgres
}

archives() {
  find "$backup_dir" -type f | sort
}

newest() {
  find "$backup_dir" -name "$1" | sort | tail -n 1
}

put_photo() {
  dc exec -T backend sh -c "cat >/data/media/$1" <"$work/$1"
}

add_photo() {
  head -c 4096 /dev/urandom >"$work/$1"
  put_photo "$1"
  sql "INSERT INTO care_logs (garden_id, pot_id, action, note, photo_path, created_at)
       SELECT area.garden_id, pot.id, 'looked_ok', 'rehearsal', '$1', now() FROM pots pot JOIN areas area ON area.id = pot.area_id ORDER BY pot.id LIMIT 1"
}

remove_photo() {
  sql "DELETE FROM care_logs WHERE photo_path = '$1'"
  dc exec -T backend rm "/data/media/$1"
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

# The photos become one link that points out of the media folder, under a name the game would serve.
link_among_photos() {
  mkdir photos
  ln -s /data/ca/ca.key photos/00000000000000000000000000000000.jpg
  tar -C photos -cf media.tar .
  rm -r photos
  set_manifest ".sha256[\"media.tar\"] = \"$(sha256 media.tar)\""
}

# The photos become one member of the given name, written by Python so that names tar would not pack get in.
odd_member() {
  dc exec -T backend python -c '
import io, sys, tarfile

with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as packed:
    member = tarfile.TarInfo(sys.argv[1])
    member.size = 3
    packed.addfile(member, io.BytesIO(b"new"))' "$1" >media.tar
  set_manifest ".sha256[\"media.tar\"] = \"$(sha256 media.tar)\""
}

# Sets a garden aside the way the swap does, leaving an empty one in its place and the backend stopped.
set_garden_aside() {
  dc stop backend
  sql "ALTER DATABASE garden RENAME TO garden_outgoing" postgres
  sql "CREATE DATABASE garden" postgres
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

expect_seeded() {
  [[ $(snapshot) == "$seeded" ]] || fail "$1"
}

step "Start the throwaway stack $project and empty its garden"
dc build backend
dc up -d --wait postgres
dc create backend
wipe

step "Seed a garden with plants, a care log row and a photo"
dc exec -T backend poetry run python -m app.dev.seed
photo=0123456789abcdef0123456789abcdef.jpg extra=fedcba9876543210fedcba9876543210.jpg
add_photo "$photo"
seeded=$(snapshot)
[[ $seeded == *Rosemary* && $seeded == *"$photo"* ]] || fail "the snapshot does not show the seeded garden"
read_garden_state garden
head=$revision_now plants=$plants_now
((plants > 0 && care_logs_now == 1)) || fail "the seed made $plants plants and $care_logs_now care log rows"

step "Back up"
"$root/bin/backup"
archive=$(archives)
[[ -n $(find "$archive" -perm 600) ]] || fail "$archive is not readable by its owner only"
[[ -n $(find "$backup_dir" -maxdepth 0 -perm 700) ]] || fail "the folder bin/backup made is not readable by its owner only"
tar -C "$work" -xf "$archive" manifest.json
[[ $(jq -c '[.format, .alembic_revision, .counts.plants, .counts.care_logs, .counts.photo_files]' "$work/manifest.json") == "[1,\"$head\",$plants,1,1]" ]] ||
  fail "the manifest does not match the garden: $(cat "$work/manifest.json")"

step "Restore into an emptied garden and compare every row and photo"
wipe
read_garden_state garden && read_photo_count
[[ "$revision_now $plants_now $care_logs_now $photos_now" == "$head 0 0 0" ]] || fail "the wipe left something behind"
expect_refusal "database does not match its manifest" "$(tampered "$archive" rows.tar set_manifest '.counts.plants = 99')"
"$root/bin/restore" "$archive"
expect_seeded "the restored garden differs from the one backed up"
dc exec -T backend cat "/data/media/$photo" | cmp - "$work/$photo" || fail "the restored photo differs"

step "A garden that holds anything is refused"
expect_refusal "Pass --replace" "$archive"

step "A garden whose state cannot be read is refused, not taken for empty"
dc exec -T backend rm "/data/media/$photo"
sql "INSERT INTO alembic_version VALUES ('extra')"
expect_refusal "could not be counted" "$archive"
sql "DELETE FROM alembic_version"
expect_refusal "could not be counted" "$archive"
sql "INSERT INTO alembic_version VALUES ('$head')"
put_photo "$photo"
expect_seeded "the garden was not put back for the next step"

step "A damaged or foreign archive is refused before anything else, even with --replace"
expect_refusal "revision 9999, which this code (at revision $head) does not know" --replace \
  "$(tampered "$archive" newer.tar set_manifest '.alembic_revision = "9999"')"
expect_refusal "garden.dump does not match its checksum" --replace \
  "$(tampered "$archive" damaged.tar sh -c 'echo damage >>garden.dump')"
expect_refusal "media.tar does not match its checksum" --replace \
  "$(tampered "$archive" photos.tar sh -c 'echo damage >>media.tar')"
expect_refusal "photos do not match its manifest" --replace \
  "$(tampered "$archive" count.tar set_manifest '.counts.photo_files = 5')"
expect_refusal "not a plain file" --replace "$(tampered "$archive" link.tar link_among_photos)"
expect_refusal "/data/ca/evil.jpg is not a plain file" --replace "$(tampered "$archive" absolute.tar odd_member /data/ca/evil.jpg)"
expect_refusal "../evil.jpg is not a plain file" --replace "$(tampered "$archive" climbing.tar odd_member ../evil.jpg)"
expect_refusal ".outgoing.moving/evil.jpg is not a plain file" --replace \
  "$(tampered "$archive" reserved.tar odd_member .outgoing.moving/evil.jpg)"
expect_refusal "format 2 and this code reads format 1" --replace \
  "$(tampered "$archive" format.tar set_manifest '.format = 2')"
echo "not an archive" >"$work/notes.tar"
expect_refusal "not a tar archive" --replace "$work/notes.tar"
tar -C "$root" -cf "$work/other.tar" README.md
expect_refusal "not a garden backup" --replace "$work/other.tar"

step "A garden an earlier restore set aside is never dropped by the next one"
sql "CREATE DATABASE garden_outgoing" postgres
expect_refusal "Run 'bin/restore --roll-back' to put it back" --replace "$archive"
sql "DROP DATABASE garden_outgoing" postgres
expect_refusal "no garden is set aside" --roll-back

step "A restore that finished but was not cleared away is resolved without losing the live garden"
dc exec -T backend sh -c 'mkdir /data/media/.outgoing && echo old >/data/media/.outgoing/dddddddddddddddddddddddddddddddd.jpg'
expect_refusal "no garden is set aside" --roll-back
expect_refusal "exec backend rm -rf /data/media/.outgoing' deletes them" --replace "$archive"
dc exec -T backend rm -rf /data/media/.outgoing
expect_seeded "clearing the replaced photos away changed the live garden"
earlier=$(newest "$project-pre-restore-*.tar")
dc stop backend
sql "CREATE DATABASE garden_outgoing TEMPLATE garden" postgres
dc start backend
wait_for_backend
add_photo "$extra"
dc exec -T backend sh -c "mkdir /data/media/.outgoing && cp /data/media/$photo /data/media/.outgoing/"
"$root/bin/restore" --roll-back
expect_seeded "--roll-back did not bring back the garden that was set aside"
discarded=$(newest "$project-pre-restore-*.tar")
[[ -n $discarded && $discarded != "$earlier" ]] || fail "--roll-back discarded a working garden without backing it up"
tar -C "$work" -xf "$discarded" manifest.json
[[ $(jq -c '[.counts.care_logs, .counts.photo_files]' "$work/manifest.json") == "[2,2]" ]] || fail "the backup --roll-back took is not of the garden it discarded"

step "--dev is pinned to garden-dev whatever the shell says"
COMPOSE_PROJECT_NAME=$dev_project expect_refusal "Use --dev" --replace "$archive"
if [[ -n $(docker ps -aq --filter "label=com.docker.compose.project=$dev_project") ]]; then
  echo "Skipped the rest: a $dev_project stack exists on this machine, and the rehearsal never acts on it."
else
  expect_refusal "Compose project $dev_project" --dev --replace "$archive"
  listing=$(archives)
  if "$root/bin/backup" --dev; then
    fail "backup --dev wrote an archive of $project"
  fi
  [[ $(archives) == "$listing" ]] || fail "backup --dev wrote an archive"
fi

step "--replace backs up the garden it overwrites, and that backup restores"
add_photo "$extra"
changed=$(snapshot)
"$root/bin/restore" --replace "$archive"
expect_seeded "the replaced garden differs from the one backed up"
safety=$(newest "$project-pre-restore-*.tar")
[[ -n $(find "$safety" -perm 600) ]] || fail "no owner-only backup was taken before replacing"
tar -C "$work" -xf "$safety" manifest.json
[[ $(jq -c '[.counts.care_logs, .counts.photo_files]' "$work/manifest.json") == "[2,2]" ]] || fail "the backup taken before replacing is not of the replaced garden"
"$root/bin/restore" --replace "$safety"
[[ $(snapshot) == "$changed" ]] || fail "the backup taken before replacing does not bring that garden back"
"$root/bin/restore" --replace "$archive"
expect_seeded "the garden was not put back for the next step"

step "A restore that fails after the swap puts the garden back, photos included"
add_photo "$extra"
parent=$(dc exec -T backend poetry run alembic show head | awk '/^Parent:/ {print $2}')
sql "UPDATE alembic_version SET version_num = '$parent'"
"$root/bin/backup"
unmigratable=$(newest "$project-2*.tar")
sql "UPDATE alembic_version SET version_num = '$head'"
remove_photo "$extra"
expect_seeded "the garden was not put back before the failing restore"
if output=$("$root/bin/restore" --replace "$unmigratable" 2>&1); then
  fail "an archive whose migration fails was restored: $output"
fi
echo "$output"
[[ $output == *"The garden is as it was before the restore"* ]] || fail "the failed restore did not say it put the garden back"
expect_seeded "the failed restore did not put the garden back"
rm "$unmigratable"

step "--roll-back puts back a garden that an interrupted restore moved aside"
set_garden_aside
dc run --rm --no-deps -T backend sh -c 'cd /data/media && mkdir .outgoing && mv ./*.jpg .outgoing && echo new >ffffffffffffffffffffffffffffffff.jpg'
"$root/bin/restore" --roll-back
expect_seeded "--roll-back did not put the garden back"

step "--roll-back finishes a roll-back that was itself cut short"
add_photo "$extra"
both=$(snapshot)
set_garden_aside
dc run --rm --no-deps -T backend sh -c "cd /data/media && mkdir .outgoing.moving && mv $extra .outgoing.moving"
"$root/bin/restore" --roll-back
[[ $(snapshot) == "$both" ]] || fail "--roll-back did not finish moving the photos back"
set_garden_aside
"$root/bin/restore" --roll-back
[[ $(snapshot) == "$both" ]] || fail "--roll-back did not finish with the photos back and the database still aside"
remove_photo "$extra"
expect_seeded "the garden was not put back for the next step"

step "An older archive is brought up to date by the backend's start-up migration"
dc exec -T backend poetry run alembic downgrade -1
[[ $(sql "SELECT version_num FROM alembic_version") != "$head" ]]
"$root/bin/backup"
old_archive=$(newest "$project-2*.tar")
wipe
"$root/bin/restore" "$old_archive"
read_garden_state garden
[[ "$revision_now $plants_now $care_logs_now" == "$head $plants 1" ]] || fail "the older archive was not migrated"

step "Backups delete nothing without --keep, and --keep 2 leaves this project's newest two"
nightly="$project-2???????T??????Z.tar"
sibling=$backup_dir/$project-2-20200101T000000Z.tar
: >"$sibling"
chmod 755 "$backup_dir"
sleep 1
"$root/bin/backup"
[[ -n $(find "$backup_dir" -maxdepth 0 -perm 755) ]] || fail "bin/backup changed the mode of a folder it did not make"
[[ -n $(find "$(newest "$nightly")" -perm 600) ]] || fail "an archive in an open folder is not readable by its owner only"
[[ $(find "$backup_dir" -name "$nightly" | wc -l) -eq 3 ]] || fail "expected three archives"
sleep 1
"$root/bin/backup" --keep 2
kept=$(find "$backup_dir" -name "$nightly" | sort)
[[ $(wc -l <<<"$kept") -eq 2 && $kept != *"$archive"* && $kept != *"$old_archive"* ]] || fail "--keep 2 left: $kept"
[[ -f $safety ]] || fail "--keep deleted the backup taken before replacing"
[[ -f $sibling ]] || fail "--keep deleted another project's archive"

passed=1
echo
echo "The rehearsal passed on $project. Its volumes are left in place: $(docker volume ls -q --filter "label=com.docker.compose.project=$project" | tr '\n' ' ')"
