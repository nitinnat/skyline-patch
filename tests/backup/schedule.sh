#!/usr/bin/env bash
# Checks bin/schedule-backup without launchd: launchctl and docker are stubs on the PATH, HOME and the archive folder
# are temporary, so no job is ever loaded and nothing outside the temporary folder is written. Runs on Linux too.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/home"
cat >"$tmp/bin/docker" <<'STUB'
#!/bin/sh
echo '{"name":"skyline-schedule-test"}'
STUB
cat >"$tmp/bin/launchctl" <<'STUB'
#!/bin/sh
echo "$*" >>"$LAUNCHCTL_CALLS"
STUB
chmod +x "$tmp/bin/docker" "$tmp/bin/launchctl"
export HOME=$tmp/home PATH=$tmp/bin:$PATH GARDEN_BACKUP_DIR=$tmp/backups LAUNCHCTL_CALLS=$tmp/calls
label=com.skyline-patch.backup.skyline-schedule-test
plist=$HOME/Library/LaunchAgents/$label.plist
archive=$GARDEN_BACKUP_DIR/skyline-schedule-test-20261201T000000Z.tar
run() { "$root/bin/schedule-backup" "$@"; }

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

has() {
  grep -qF -- "$1" "$plist" || fail "the plist lacks $1"
}

run --install >/dev/null
run --install >/dev/null
[[ $(find "$HOME/Library/LaunchAgents" -type f | wc -l) -eq 1 ]] || fail "installing twice left more than one file"
has "<string>$root/bin/backup</string>"
has "<string>--keep</string>"
has "<string>14</string>"
has "<string>$GARDEN_BACKUP_DIR/backup.log</string>"
has "<key>PATH</key><string>$tmp/bin:"
has "<key>COMPOSE_PROJECT_NAME</key><string>skyline-schedule-test</string>"
[[ $(perl -e 'printf "%o", (stat shift)[2] & 0777' "$plist") == 600 ]] || fail "the plist is not mode 600"
[[ $(perl -e 'printf "%o", (stat shift)[2] & 0777' "$GARDEN_BACKUP_DIR/backup.log") == 600 ]] || fail "the log is not mode 600"
[[ $(grep -c "^bootstrap gui/$(id -u) $plist$" "$LAUNCHCTL_CALLS") -eq 2 ]] || fail "install did not bootstrap the plist"
if command -v plutil >/dev/null; then
  plutil -lint "$plist" >/dev/null || fail "plutil rejects the plist"
else
  echo "plutil is not here (not macOS): skipped linting the plist"
fi

! run --status >/dev/null 2>&1 || fail "status passed with no archive"
: >"$archive"
run --status >/dev/null || fail "status failed with a fresh archive"
touch -t "$(perl -MPOSIX -e 'print strftime("%Y%m%d%H%M", localtime(time - 3 * 86400))')" "$archive"
! run --status >/dev/null 2>&1 || fail "status passed with a three-day-old archive"
run --status --max-age 100 >/dev/null || fail "status failed within --max-age"

run --remove >/dev/null
[[ ! -e $plist ]] || fail "remove left the plist"
[[ -e $archive && -e $GARDEN_BACKUP_DIR/backup.log ]] || fail "remove deleted an archive or the log"
grep -q "^bootout gui/$(id -u)/$label$" "$LAUNCHCTL_CALLS" || fail "remove did not boot the job out"
echo "bin/schedule-backup: all checks passed"
