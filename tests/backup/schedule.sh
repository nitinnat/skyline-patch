#!/usr/bin/env bash
# Checks bin/schedule-backup without launchd: launchctl and docker are stubs on the PATH, and the checkout, HOME and the
# archive folder are temporary, so no job is ever loaded and nothing outside the temporary folder is written. The
# launchctl stub plays the probe job, refusing folders under LAUNCHD_DENIED as macOS does Documents. Runs on Linux too.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
checkout=$tmp/checkout
mkdir -p "$tmp/bin" "$tmp/home" "$checkout/bin"
cp "$root/bin/backup" "$root/bin/garden-stack.sh" "$root/bin/schedule-backup" "$root/bin/verify-backup" "$checkout/bin/"
printf 'name: skyline-schedule-test\nservices: {}\n' >"$tmp/compose-config"
cat >"$tmp/bin/docker" <<'STUB'
#!/bin/sh
case "$*" in
  "compose config --format json") echo '{"name":"skyline-schedule-test"}' ;;
  "compose config") cat "$COMPOSE_CONFIG" ;;
  *) exit 1 ;;
esac
STUB
cat >"$tmp/bin/launchctl" <<'STUB'
#!/bin/sh
echo "$*" >>"$LAUNCHCTL_CALLS"
case "$1 $3" in
  "bootstrap "*probe.plist)
    out=$(sed -n 's|.*<key>StandardOutPath</key><string>\(.*\)</string>|\1|p' "$3")
    dir=$(sed -n 's|^    <string>\(.*\)</string>$|\1|p' "$3" | tail -n 1)
    case $dir in
      "$LAUNCHD_DENIED"*) echo "ls: $dir: Operation not permitted" ;;
      *) ls -a "$dir" ;;
    esac >"$out"
    ;;
  "print "*) [ -z "$LAUNCHD_UNLOADED" ] ;;
esac
STUB
chmod +x "$tmp/bin/docker" "$tmp/bin/launchctl"
export HOME=$tmp/home PATH=$tmp/bin:$PATH GARDEN_BACKUP_DIR=$tmp/backups LAUNCHCTL_CALLS=$tmp/calls \
  COMPOSE_CONFIG=$tmp/compose-config LAUNCHD_DENIED=/nonexistent LAUNCHD_UNLOADED=""
label=com.skyline-patch.backup.skyline-schedule-test
plist=$HOME/Library/LaunchAgents/$label.plist
runner="$HOME/Library/Application Support/skyline-patch/skyline-schedule-test"
archive=$GARDEN_BACKUP_DIR/skyline-schedule-test-20261201T000000Z.tar
run() { "$checkout/bin/schedule-backup" "$@"; }

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

has() {
  grep -qF -- "$1" "$plist" || fail "the plist lacks $1"
}

mode() {
  perl -e 'printf "%o", (stat shift)[2] & 0777' "$1"
}

run --install >/dev/null
run --install >/dev/null
[[ $(find "$HOME/Library/LaunchAgents" -type f | wc -l) -eq 1 ]] || fail "installing twice left more than one file"
has "<string>$runner/bin/schedule-backup</string>"
has "<string>--run</string>"
has "<key>WorkingDirectory</key><string>$runner</string>"
has "<key>GARDEN_BACKUP_DIR</key><string>$GARDEN_BACKUP_DIR</string>"
has "<string>$GARDEN_BACKUP_DIR/backup.log</string>"
has "<key>PATH</key><string>$tmp/bin:"
has "<key>COMPOSE_PROJECT_NAME</key><string>skyline-schedule-test</string>"
! grep -qF "$checkout" "$plist" || fail "the plist names the checkout, which launchd may not be able to read"
[[ $(mode "$plist") == 600 ]] || fail "the plist is not mode 600"
[[ $(mode "$GARDEN_BACKUP_DIR/backup.log") == 600 ]] || fail "the log is not mode 600"
[[ $(mode "$runner") == 700 && $(mode "$(dirname "$runner")") == 700 ]] || fail "the runner folders are not mode 700"
[[ $(mode "$runner/docker-compose.yml") == 600 ]] || fail "the resolved Compose settings are not mode 600"
cmp -s "$runner/docker-compose.yml" "$tmp/compose-config" || fail "the runner lacks the resolved Compose settings"
for file in backup garden-stack.sh schedule-backup verify-backup; do
  cmp -s "$checkout/bin/$file" "$runner/bin/$file" || fail "the runner's $file is not a copy of the checkout's"
done
[[ ! -e $checkout/backups ]] || fail "install touched the checkout's backups/ with GARDEN_BACKUP_DIR set"
[[ $(grep -c "^bootstrap gui/$(id -u) $plist$" "$LAUNCHCTL_CALLS") -eq 2 ]] || fail "install did not bootstrap the plist"
[[ -z $(find "$tmp" -name probe.plist) ]] || fail "the probe job's plist was left behind"
if command -v plutil >/dev/null; then
  plutil -lint "$plist" >/dev/null || fail "plutil rejects the plist"
else
  echo "plutil is not here (not macOS): skipped linting the plist"
fi

! run --status >/dev/null 2>&1 || fail "status passed with no archive"
: >"$archive"
out=$(run --status 2>&1) && fail "status passed with an unverified archive"
[[ $out == *"has not passed verification"*"bin/verify-backup \"$archive\""* ]] ||
  fail "status did not say the newest archive is unverified and how to verify it: $out"
echo '{"verified_at":"2026-12-01T00:00:05Z","counts":{"plants":3,"care_logs":1,"photo_files":1}}' >"$archive.verified"
out=$(run --status) || fail "status failed with a fresh, verified archive"
[[ $out == *"Verified at 2026-12-01T00:00:05Z: it restores with 3 plants"* ]] || fail "status did not show the verification: $out"
: >"$GARDEN_BACKUP_DIR/skyline-schedule-test-20261201T010000Z.tar"
! run --status >/dev/null 2>&1 || fail "status passed when only an older archive is verified"
rm "$GARDEN_BACKUP_DIR/skyline-schedule-test-20261201T010000Z.tar"
GARDEN_BACKUP_DIR="" run --status >/dev/null || fail "status did not read the archive folder from the plist"
LAUNCHD_UNLOADED=1 run --status >/dev/null 2>&1 && fail "status passed with the job not loaded"
echo "# changed by a pull" >>"$checkout/bin/backup"
out=$(run --status 2>&1) && fail "status passed with bin/backup changed"
[[ $out == *"install again"* ]] || fail "status did not say to install again after bin/backup changed"
run --install >/dev/null
echo "  extra: 1" >>"$tmp/compose-config"
! run --status >/dev/null 2>&1 || fail "status did not see that the Compose settings changed"
run --install >/dev/null
run --status >/dev/null || fail "status failed after installing again"
touch -t "$(perl -MPOSIX -e 'print strftime("%Y%m%d%H%M", localtime(time - 3 * 86400))')" "$archive"
! run --status >/dev/null 2>&1 || fail "status passed with a three-day-old archive"
run --status --max-age 100 >/dev/null || fail "status failed within --max-age"

log=$GARDEN_BACKUP_DIR/backup.log
seq 2500 >"$log"
(cd "$runner" && "$runner/bin/schedule-backup" --run) || true
[[ $(wc -l <"$log") -lt 1100 ]] || fail "the job did not trim its log"
{ grep -q "^1501$" "$log" && grep -q "scheduled backup$" "$log"; } || fail "the job's log lacks its last lines or its own"
[[ $(mode "$log") == 600 ]] || fail "the trimmed log is not mode 600"

run --remove >/dev/null
[[ ! -e $plist ]] || fail "remove left the plist"
[[ ! -e $runner/bin && ! -e $runner/docker-compose.yml ]] || fail "remove left the runner's copies"
[[ -e $archive && -e $log ]] || fail "remove deleted an archive or the log"
grep -q "^bootout gui/$(id -u)/$label$" "$LAUNCHCTL_CALLS" || fail "remove did not boot the job out"

# A checkout launchd cannot read: the archives move to the runner, and backups/ here must become a link to them.
unset GARDEN_BACKUP_DIR
export LAUNCHD_DENIED=$checkout
mkdir "$checkout/backups"
: >"$checkout/backups/skyline-schedule-test-20261202T000000Z.tar"
echo '{"verified_at":"2026-12-02T00:00:05Z","counts":{"plants":3,"care_logs":1,"photo_files":1}}' \
  >"$checkout/backups/skyline-schedule-test-20261202T000000Z.tar.verified"
! run --install >/dev/null 2>&1 || fail "install replaced a backups/ that holds archives"
[[ ! -e $plist && -d $checkout/backups && ! -L $checkout/backups ]] || fail "a refused install changed something"
[[ ! -e $runner/bin ]] || fail "a refused install made the runner"
mkdir -p "$runner/backups" && mv -n "$checkout/backups"/* "$runner/backups"/ && rmdir "$checkout/backups"
run --install >/dev/null
[[ $(readlink "$checkout/backups") == "$runner/backups" ]] || fail "backups/ does not link to the runner's archives"
has "<key>GARDEN_BACKUP_DIR</key><string>$runner/backups</string>"
has "<string>$runner/backups/backup.log</string>"
[[ $(mode "$runner/backups") == 700 ]] || fail "the runner's archive folder is not mode 700"
run --status --max-age 100 >/dev/null || fail "status did not find the archive through the plist"
run --install >/dev/null || fail "installing again over the link failed"
run --remove >/dev/null

# Paths a plist would need escaped are refused before anything is made.
mkdir -p "$tmp/a&b" "$tmp/home2"
cp -R "$checkout/bin" "$tmp/a&b/"
out=$(HOME=$tmp/home2 LAUNCHD_DENIED=/nonexistent "$tmp/a&b/bin/schedule-backup" --install 2>&1) &&
  fail "install accepted a path holding &"
[[ $out == *"holds &, < or >"* ]] || fail "install did not say why it refused a path holding &"
[[ -z $(ls -A "$tmp/home2") && ! -e "$tmp/a&b/backups" ]] || fail "a refused install made something"
echo "bin/schedule-backup: all checks passed"
