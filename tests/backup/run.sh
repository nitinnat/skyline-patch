#!/usr/bin/env bash
# Rehearses bin/backup and bin/restore end to end on a throwaway Compose project with its own volumes: a full round
# trip, each refusal, a restore that fails after the swap, and real signals sent to running ones. It wipes that project's garden, so it only ever runs on
# a project whose name ends in "-test", and it writes archives to a temporary folder (its lock file is named after it). It stops the containers it
# started and leaves the volumes. After the first three steps, every step starts and ends on the seeded garden.
set -euo pipefail

export COMPOSE_PROJECT_NAME=${BACKUP_TEST_PROJECT:-skyline-backup-test}
[[ $COMPOSE_PROJECT_NAME == *-test ]] || {
  echo "Refusing to rehearse on $COMPOSE_PROJECT_NAME: the project name must end in -test." >&2
  exit 1
}
# shellcheck source=bin/garden-stack.sh
source "$(dirname "${BASH_SOURCE[0]}")/../../bin/garden-stack.sh"
"$root/tests/backup/schedule.sh"
python3 "$root/tests/backup/conformance.py"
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

# Runs a command on the photos in the running backend, which is quicker than a one-off container, or in a one-off.
photos_reader() {
  if [[ $(docker inspect -f '{{.State.Status}}' "$(service_container backend)") == running ]]; then
    dc exec -T backend "$@"
  else
    in_media "$@"
  fi
}

# Every row of every table, a checksum of every photo, and anything a restore left lying about.
snapshot() {
  sql "SELECT format('SELECT %L, t::text FROM %I t ORDER BY 2;', tablename, tablename) FROM pg_tables WHERE schemaname = 'public' ORDER BY 1" |
    dc exec -T postgres psql -U garden -d garden -v ON_ERROR_STOP=1 -Atq
  photos_reader sh -c 'cd /data/media && find . -type f | sort | xargs -r sha256sum && find . -mindepth 1 -type d | sort'
  sql "SELECT datname FROM pg_database WHERE datname LIKE 'garden%' ORDER BY 1" postgres
}

archives() {
  find "$backup_dir" -name '*.tar' | sort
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

# Sets a garden aside the way the swap does, leaving the backend stopped and in its place a copy without its care log.
set_garden_aside() {
  dc stop backend
  sql "ALTER DATABASE garden RENAME TO garden_outgoing" postgres
  sql "CREATE DATABASE garden TEMPLATE garden_outgoing" postgres
  sql "DELETE FROM care_logs"
}

# The newest archive of a kind (pre-restore or roll-back) must be new since the given one and hold this many care log
# rows and photos.
expect_new_safety_copy() {
  local copy
  copy=$(newest "$project-$1-*.tar")
  [[ -n $copy && $copy != "$2" ]] || fail "$3: no $1 backup was taken of the garden it replaced"
  tar -C "$work" -xf "$copy" manifest.json
  [[ $(jq -c '[.counts.care_logs, .counts.photo_files]' "$work/manifest.json") == "$4" ]] ||
    fail "$3: the backup is not of the garden it replaced: $(cat "$work/manifest.json")"
}

# Starts bin/restore with the given arguments in a process group of its own, as a terminal would, logging to $log.
start_restore() {
  log=$work/restore.log
  set -m
  "$root/bin/restore" "$@" </dev/null >"$log" 2>&1 &
  running=$!
  set +m
}

wait_for_line() {
  until grep -q "$1" "$log"; do
    kill -0 "$running" 2>/dev/null || fail "bin/restore ended before saying '$1': $(cat "$log")"
    sleep 0.1
  done
}

wait_for_one_offs() {
  while [[ -n $(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.oneoff=True) ]]; do
    sleep 1
  done
}

photo_steps() {
  docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=garden.photo-step=1 | wc -l
}

# True once a photo step is waiting its turn on the photo lock: flock is its only process, having started nothing yet.
queued_on_lock() {
  local step processes
  for step in $(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=garden.photo-step=1); do
    processes=$(docker top "$step" -o pid,args | sed 1d)
    [[ $processes == *" flock /data/media "* && $processes != *$'\n'* ]] && return
  done
  return 1
}

# The one-off containers below hold until this lets them go, which stands for Docker starting or ending them late.
let_go() {
  docker exec "$1" touch /tmp/let-go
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

# bin/verify-backup must fail with the given words, leaving no record, no throwaway database and the garden as it was.
expect_not_verified() {
  local words=$1 before output
  before=$(snapshot)
  if output=$("$root/bin/verify-backup" "$2" 2>&1); then
    fail "verify-backup $2 passed: $output"
  fi
  echo "$output"
  [[ $output == *"NOT VERIFIED"*"$words"* ]] || fail "verify-backup $2 did not say '$words'"
  [[ ! -e $2.verified ]] || fail "verify-backup $2 left a record of a pass"
  [[ $(sql "SELECT count(*) FROM pg_database WHERE datname LIKE 'garden\_verify\_%'" postgres) == 0 ]] ||
    fail "verify-backup $2 left a throwaway database behind"
  [[ $(snapshot) == "$before" ]] || fail "verify-backup $2 changed the garden"
}

flip_byte() {
  perl -e 'open(my $f, "+<", shift) or die; seek($f, 200, 0); read($f, my $c, 1); seek($f, 200, 0); print $f chr(ord($c) ^ 1)' "$1"
}

# The dump is cut short, as by a disk that filled up, and its checksum made to match.
truncate_dump() {
  head -c 2000 garden.dump >garden.cut
  mv garden.cut garden.dump
  set_manifest ".sha256[\"garden.dump\"] = \"$(sha256 garden.dump)\""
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

step "bin/verify-backup restores an archive into a throwaway database, and fails a damaged one"
before=$(snapshot)
"$root/bin/verify-backup" "$archive"
[[ $(snapshot) == "$before" ]] || fail "verify-backup changed the garden or left a throwaway database behind"
[[ -n $(find "$archive.verified" -perm 600) ]] || fail "$archive.verified is not readable by its owner only"
[[ $(jq -c '[.alembic_revision, .counts.plants, .counts.care_logs, .counts.photo_files]' "$archive.verified") == "[\"$head\",$plants,1,1]" ]] ||
  fail "the record of the pass does not give the counts: $(cat "$archive.verified")"
expect_not_verified "garden.dump does not match its checksum" "$(tampered "$archive" flipped.tar flip_byte garden.dump)"
expect_not_verified "the restored database holds $plants plants and 1 care log rows at revision $head, and the manifest says $((plants + 1))" \
  "$(tampered "$archive" plants.tar set_manifest '.counts.plants += 1')"
expect_not_verified "the restored database holds $plants plants and 1 care log rows at revision $head, and the manifest says $plants and 2" \
  "$(tampered "$archive" care-logs.tar set_manifest '.counts.care_logs += 1')"
expect_not_verified "pg_restore could not load garden.dump" "$(tampered "$archive" truncated.tar truncate_dump)"
expect_not_verified "photos do not match its manifest" "$(tampered "$archive" photo-count.tar set_manifest '.counts.photo_files += 1')"
cp "$archive" "$work/reverified.tar"
"$root/bin/verify-backup" "$work/reverified.tar" >/dev/null
flip_byte "$work/reverified.tar"
expect_not_verified "" "$work/reverified.tar"

step "bin/backup refuses the options only bin/restore passes, writing nothing"
for option in --pre-restore --roll-back; do
  if output=$("$root/bin/backup" "$option" 2>&1); then
    fail "bin/backup $option ran without bin/restore"
  fi
  [[ $output == *"only for bin/restore"* ]] || fail "bin/backup $option did not say it is only for bin/restore: $output"
  [[ $(archives) == "$archive" ]] || fail "bin/backup $option wrote an archive"
done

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

step "A garden an earlier restore set aside is never dropped by the next one, which says so with the backend stopped too"
sql "CREATE DATABASE garden_outgoing" postgres
expect_refusal "Run 'bin/restore --roll-back' to put it back" --replace "$archive"
dc stop backend
expect_refusal "Run 'bin/restore --roll-back' to put it back" --replace "$archive"
sql "DROP DATABASE garden_outgoing" postgres
expect_refusal "no garden is set aside" --roll-back
expect_refusal "could not say which schema revision this code is at. If the game is stopped" --replace "$archive"
expect_refusal "garden.dump does not match its checksum" --replace "$work/damaged.tar"
dc start backend
wait_for_backend

step "A restore that finished but was not cleared away is resolved without losing the live garden, by the command it prints"
dc exec -T backend sh -c 'cd /data/media && mkdir .outgoing .outgoing.moving .outgoing.discarding &&
  echo old >.outgoing/dddddddddddddddddddddddddddddddd.jpg && echo old >.outgoing.moving/eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.jpg'
expect_refusal "no garden is set aside" --roll-back
clear_away="${compose[*]} exec backend sh -c \"rm -rf /data/media/.outgoing*\""
expect_refusal "'$clear_away' deletes them" --replace "$archive"
(cd "$root" && sh -c "$clear_away" </dev/null)
expect_seeded "the printed command did not clear every leftover away, or changed the live garden"
earlier=$(newest "$project-roll-back-*.tar")
pre_restore=$(newest "$project-pre-restore-*.tar")
dc stop backend
sql "CREATE DATABASE garden_outgoing TEMPLATE garden" postgres
dc start backend
wait_for_backend
add_photo "$extra"
dc exec -T backend sh -c "mkdir /data/media/.outgoing && cp /data/media/$photo /data/media/.outgoing/"
expect_refusal "an earlier restore went through and the backend is running on the garden it restored" --replace "$archive"
"$root/bin/restore" --roll-back
expect_seeded "--roll-back did not bring back the garden that was set aside"
expect_new_safety_copy roll-back "$earlier" "--roll-back from a working garden" "[2,2]"
[[ $(newest "$project-pre-restore-*.tar") == "$pre_restore" ]] || fail "--roll-back wrote a pre-restore archive, which could pass for the garden from before"

step "A roll-back cut during its delete, then a backend started by hand, reads as not finished"
set_garden_aside
dc run --rm --no-deps -T backend sh -c 'cd /data/media && mkdir .outgoing .outgoing.discarding && mv ./*.jpg .outgoing'
dc start backend
wait_for_backend
expect_refusal "an earlier restore did not finish" --replace "$archive"
"$root/bin/restore" --roll-back
expect_seeded "--roll-back did not finish a roll-back cut during its delete"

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
earlier=$(newest "$project-pre-restore-*.tar")
"$root/bin/restore" --replace "$archive"
expect_seeded "the replaced garden differs from the one backed up"
expect_new_safety_copy pre-restore "$earlier" "--replace" "[2,2]"
safety=$(newest "$project-pre-restore-*.tar")
[[ -n $(find "$safety" -perm 600) ]] || fail "the backup taken before replacing is not readable by its owner only"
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

step "A restore that stops before the swap says nothing was changed, even when what it loaded cannot be cleared away, and the same command runs again"
dc exec -T postgres sh -c 'until psql -U garden -d postgres -Atqc "SELECT datname FROM pg_database" | grep -qx garden_incoming; do sleep 0.1; done
  psql -U garden -d garden_incoming -qc "SELECT pg_sleep(120)"' >/dev/null 2>&1 &
holder=$!
if output=$("$root/bin/restore" --replace "$(tampered "$archive" rows.tar set_manifest '.counts.plants = 99')" 2>&1); then
  fail "an archive whose database does not match its manifest was restored: $output"
fi
echo "$output"
[[ $output == *"Nothing was changed"*"could not be cleared away"* ]] || fail "the stopped restore did not say what it left behind"
sql "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'garden_incoming'" postgres >/dev/null
wait "$holder" || true
"$root/bin/restore" --replace "$archive"
expect_seeded "the next restore did not clear away what the stopped one left"

step "--roll-back puts back a garden that an interrupted restore moved aside, and backs up the one in place first"
set_garden_aside
dc run --rm --no-deps -T backend sh -c 'cd /data/media && mkdir .outgoing && mv ./*.jpg .outgoing && echo new >ffffffffffffffffffffffffffffffff.jpg'
expect_refusal "Run 'bin/restore --roll-back' to put it back" --replace "$archive"
earlier=$(newest "$project-roll-back-*.tar")
"$root/bin/restore" --roll-back
expect_seeded "--roll-back did not put the garden back"
expect_new_safety_copy roll-back "$earlier" "--roll-back with the backend stopped" "[0,1]"

step "--roll-back refuses, changing nothing and saying why, when the garden in place cannot be backed up"
set_garden_aside
mkdir "$work/full"
chmod 500 "$work/full"
GARDEN_BACKUP_DIR=$work/full expect_refusal "the usual cause is a full disk" --roll-back
chmod 700 "$work/full"
sql "DROP DATABASE garden" postgres
sql "CREATE DATABASE garden" postgres
expect_refusal "the garden in place could not be backed up" --roll-back
sql "DROP DATABASE garden" postgres
sql "ALTER DATABASE garden_outgoing RENAME TO garden" postgres
dc start backend
wait_for_backend
expect_seeded "the garden was not put back for the next step"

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

step "--roll-back waits for a photo step that outlived its client"
set_garden_aside
late=$project-late-swap
dc run -d --rm --no-deps --name "$late" backend sh -c 'timeout 120 sh -c "until [ -e /tmp/let-go ]; do sleep 0.1; done";
  cd /data/media && mkdir .outgoing.moving &&
  find . -mindepth 1 -maxdepth 1 ! -name .outgoing.moving -exec mv -t .outgoing.moving {} + && mv .outgoing.moving .outgoing' >/dev/null
start_restore --roll-back
wait_for_line "Waiting for the one-off containers $late "
let_go "$late"
status=0
wait "$running" || status=$?
cat "$log"
((status == 0)) || fail "the roll-back did not finish once the photo step it waited for had ended: it exited $status"
wait_for_one_offs
expect_seeded "--roll-back did not wait for the photo step, which then moved the garden's photos aside"

step "--roll-back takes turns on the photo lock with a photo step it does not wait for, such as one a signal let start late"
set_garden_aside
dc run --rm --no-deps -T backend sh -c 'cd /data/media && mkdir .outgoing && mv ./*.jpg .outgoing && echo new >ffffffffffffffffffffffffffffffff.jpg'
# A late copy of the roll-back's own photo step: it deletes the photos in place once the ones from before look back,
# or once let go after the roll-back's own photo step has queued behind it on the lock.
late=$project-late-photo-step
dc run -d --rm --no-deps --label garden.photo-step=1 --name "$late" backend flock /data/media sh -c 'cd /data/media &&
  timeout 120 sh -c "until [ -e /tmp/let-go ] || [ ! -d .outgoing ]; do sleep 0.1; done";
  find . -mindepth 1 -maxdepth 1 ! -name .incoming ! -name .outgoing ! -name .outgoing.discarding -exec rm -rf {} +' >/dev/null
start_restore --roll-back
until queued_on_lock; do
  kill -0 "$running" 2>/dev/null || fail "the roll-back ended before its photo step queued on the lock: $(cat "$log")"
  sleep 0.2
done
let_go "$late"
status=0
wait "$running" || status=$?
cat "$log"
((status == 0)) || fail "the roll-back did not finish after taking its turn on the photo lock: it exited $status"
wait_for_one_offs
expect_seeded "--roll-back moved photos beside another photo step, which then deleted the ones it had put back"

step "--roll-back cut short past its time limit, while its own photo step waits its turn, carries on"
set_garden_aside
lock_holder=$project-lock-holder
dc run -d --rm --no-deps --label garden.photo-step=1 --name "$lock_holder" backend flock /data/media \
  timeout 120 sh -c 'until [ -e /tmp/let-go ]; do sleep 0.1; done' >/dev/null
GARDEN_ONE_OFF_WAIT=2 start_restore --roll-back
wait_for_line "Putting the garden from before back"
until (($(photo_steps) >= 2)); do
  kill -0 "$running" 2>/dev/null || fail "the roll-back ended before its photo step started: $(cat "$log")"
  sleep 0.2
done
sleep 3
kill -INT -- "-$running"
wait_for_line "Interrupted: carrying on"
(($(photo_steps) >= 2)) || fail "the photo step the signal cut short did not outlive its client, so this proves nothing"
let_go "$lock_holder"
status=0
wait "$running" || status=$?
cat "$log"
((status == 0)) || fail "the roll-back gave up on its own photo step: it exited $status"
wait_for_one_offs
expect_seeded "the roll-back cut short during its own photo step did not put the garden back"

step "--roll-back blocked by a one-off container that does not end gives up before its backup, so a retry writes no archive, and a closed terminal frees the lock"
set_garden_aside
blocker=$project-left-open
dc run -d --rm --no-deps --name "$blocker" backend sleep 120 >/dev/null
for _ in 1 2; do
  GARDEN_ONE_OFF_WAIT=2 expect_refusal "Gave up waiting for the one-off containers $blocker of $project" --roll-back
done
listing=$(archives)
start_restore --roll-back
wait_for_line "Waiting for the one-off containers $blocker "
kill -HUP -- "-$running"
status=0
wait "$running" || status=$?
cat "$log"
((status == 130)) || fail "the roll-back did not stop on the hang-up: it exited $status"
[[ $listing == "$(archives)" ]] || fail "the roll-back stopped during its wait wrote an archive"
docker kill "$blocker" >/dev/null
wait_for_one_offs
"$root/bin/restore" --roll-back
expect_seeded "--roll-back did not put the garden back once the container left open had ended"

step "--roll-back goes on through real signals, and no other run starts while it works, from this checkout or another"
mkdir "$work/checkout"
cp -R "$root/bin" "$work/checkout/"
set_garden_aside
start_restore --roll-back
# A signal that lands between two Docker calls cuts nothing, so Ctrl-C is pressed until one has cut a step short.
(
  wait_for_line "Putting the garden from before back"
  until grep -q "Interrupted: carrying on" "$log"; do
    kill -INT -- "-$running" || fail "the roll-back ended before a signal cut one of its steps short: $(cat "$log")"
    sleep 0.5
  done
  kill -TERM -- "-$running" || true
  sleep 0.5
  kill -HUP -- "-$running" || true
) &
signaller=$!
wait_for_line "backed up first"
if output=$("$root/bin/backup" 2>&1); then
  fail "bin/backup ran beside a roll-back"
fi
[[ $output == *"another bin/backup or bin/restore is running"* ]] || fail "bin/backup did not refuse beside a roll-back: $output"
if output=$("$root/bin/restore" --replace "$archive" 2>&1); then
  fail "bin/restore ran beside a roll-back"
fi
[[ $output == *"another bin/backup or bin/restore is running"* ]] || fail "bin/restore did not refuse beside a roll-back: $output"
if output=$(GARDEN_BACKUP_DIR=$work/elsewhere "$root/bin/backup" 2>&1); then
  fail "bin/backup writing to another folder ran beside a roll-back"
fi
[[ $output == *"another bin/backup or bin/restore is running"* ]] || fail "bin/backup writing to another folder did not refuse beside a roll-back: $output"
if output=$(XDG_STATE_HOME=$work/state "$work/checkout/bin/backup" 2>&1); then
  fail "bin/backup from another checkout, with XDG_STATE_HOME set, ran beside a roll-back"
fi
[[ $output == *"another bin/backup or bin/restore is running"* ]] ||
  fail "bin/backup from another checkout, with XDG_STATE_HOME set, did not refuse beside a roll-back: $output"
wait "$signaller"
status=0
wait "$running" || status=$?
cat "$log"
((status == 0)) || fail "the roll-back did not finish through the signals: it exited $status"
expect_seeded "the roll-back cut by signals did not put the garden back"

step "A restore cut short by a closed terminal puts the garden back"
add_photo "$extra"
changed=$(snapshot)
start_restore --replace "$archive"
wait_for_line "Waiting for the backend to start"
kill -HUP -- "-$running"
status=0
wait "$running" || status=$?
cat "$log"
((status == 130)) || fail "the restore did not stop on the hang-up through its own trap: it exited $status"
grep -q "The garden is as it was before the restore" "$log" || fail "the restore cut short did not say it put the garden back"
[[ $(snapshot) == "$changed" ]] || fail "the restore cut short did not put the garden back"
remove_photo "$extra"
expect_seeded "the garden was not put back for the next step"

step "A swap step that Docker starts only after the garden was put back moves nothing"
add_photo "$extra"
changed=$(snapshot)
holder=$project-photo-holder
dc run -d --rm --no-deps --label garden.photo-step=1 --name "$holder" backend flock /data/media sleep 600 >/dev/null
start_restore --replace "$archive"
until (($(photo_steps) >= 2)); do
  kill -0 "$running" 2>/dev/null || fail "the restore ended before its swap step started: $(cat "$log")"
  sleep 0.2
done
swap=$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=garden.photo-step=1 | grep -v "$(docker ps -q --filter name="^$holder\$")")
kill -HUP -- "-$running"
until (($(photo_steps) >= 3)); do
  kill -0 "$running" 2>/dev/null || fail "the restore ended before putting the photos back: $(cat "$log")"
  sleep 0.2
done
# The swap step, still queued on the lock after its client is gone, is frozen so that it runs only once the garden is back.
docker pause "$swap" >/dev/null
docker kill "$holder" >/dev/null
status=0
wait "$running" || status=$?
cat "$log"
((status == 130)) || fail "the restore cut short during its swap did not stop through its own trap: it exited $status"
grep -q "The garden is as it was before the restore" "$log" || fail "the restore cut short during its swap did not say it put the garden back"
docker unpause "$swap" >/dev/null
wait_for_one_offs
[[ $(snapshot) == "$changed" ]] || fail "the late swap step moved the photos of the garden that was put back"
expect_refusal "Pass --replace" "$archive"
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
[[ ! -e $archive.verified ]] || fail "--keep left the record of an archive it deleted"

passed=1
echo
echo "The rehearsal passed on $project. Its volumes are left in place: $(docker volume ls -q --filter "label=com.docker.compose.project=$project" | tr '\n' ' ')"
