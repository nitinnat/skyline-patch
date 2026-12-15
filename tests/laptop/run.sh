#!/usr/bin/env bash
# Rehearses bin/open-game end to end on a throwaway Compose project with its own volumes: the built frontend server in
# front of the real backend. Reaching the laptop's port opens nothing, the link from bin/open-game opens the game in
# one browser once, and no token reaches a log. It only ever runs on a project whose name ends in "-test". It stops the
# containers it started and leaves the volumes. Host: bash 3.2, Docker Compose, jq and curl.
set -euo pipefail
umask 077

export COMPOSE_PROJECT_NAME=${LAPTOP_TEST_PROJECT:-skyline-laptop-test}
[[ $COMPOSE_PROJECT_NAME == *-test ]] || {
  echo "Refusing to rehearse on $COMPOSE_PROJECT_NAME: the project name must end in -test." >&2
  exit 1
}
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
export COMPOSE_FILE=$root/docker-compose.yml:$root/tests/backup/compose.yml:$root/tests/laptop/compose.yml
game=http://localhost:${LAPTOP_TEST_PORT:-5187}
work=$(mktemp -d)
# bash 3.2 exits 0 from an unset variable once an EXIT trap is set, so passing is said outright, never assumed.
passed=""
trap 'docker compose stop; rm -rf "$work"; [[ -n $passed ]] || exit 1' EXIT

step() {
  echo
  echo "== $*"
}

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

# The status of a request as the game's own page would send it, with the cookies of one browser's jar.
status() {
  local jar=$1
  shift
  curl -s -o "$work/answer" -w '%{http_code}' -b "$work/$jar" -c "$work/$jar" -H 'x-garden-request: 1' "$@"
}

expect() {
  local wanted=$1 got
  shift
  got=$(status "$@")
  [[ $got == "$wanted" ]] || fail "expected $wanted and got $got for: ${*:2}"
}

# The token goes to curl in a file, never as an argument.
exchange() {
  printf '{"token":"%s"}' "$token" >"$work/link.json"
  status "$1" -X POST -H 'content-type: application/json' --data "@$work/link.json" "$game/api/pairing/laptop"
}

step "Start the built game"
docker compose up -d --build --wait

step "The laptop's port alone opens nothing"
expect 401 stranger "$game/api/garden"
expect 401 stranger "$game/api/today"
expect 403 stranger -X POST "$game/api/pairing/codes"
expect 403 stranger "$game/api/pairing/phone.svg"
expect 403 stranger "$game/api/pairing/ca.crt"
expect 403 stranger "$game/api/pairing/browsers"
expect 401 stranger -H 'x-garden-ingress: local guess' "$game/api/garden"
expect 200 stranger "$game/api/pairing"
[[ $(jq -c . "$work/answer") == '{"access":"none","on_laptop":true}' ]] || fail "an unopened browser was told $(cat "$work/answer")"
expect 200 stranger "$game/"

step "bin/open-game makes a link that opens the game in one browser, once"
link=$("$root/bin/open-game" --print | tail -n 1)
[[ $link =~ ^$game/#laptop=([A-Za-z0-9_-]{43})$ ]] || fail "bin/open-game --print did not end with a link to $game"
token=${BASH_REMATCH[1]}
[[ $(exchange owner) == 201 ]] || fail "the link did not open the game"
grep -q '^#HttpOnly_localhost.*garden_laptop' "$work/owner" || fail "the laptop's cookie is not HttpOnly"
{ echo "$token" && grep garden_laptop "$work/owner" | cut -f7; } >"$work/secrets"
[[ $(grep -cE '^[A-Za-z0-9_-]{43}$' "$work/secrets") == 2 ]] || fail "the cookie was not kept for the log check"
[[ $(exchange stranger) == 403 ]] || fail "the link worked twice"
expect 401 stranger "$game/api/garden"
expect 403 stranger -X POST "$game/api/pairing/codes"

step "The opened browser has the laptop's rights"
expect 200 owner "$game/api/pairing"
[[ $(jq -c . "$work/answer") == '{"access":"local","on_laptop":true}' ]] || fail "the opened browser was told $(cat "$work/answer")"
expect 201 owner -X POST "$game/api/pairing/codes"
expect 200 owner "$game/api/pairing/browsers"
# The volumes are kept between rehearsals, so earlier browsers may be listed too; the newest is last.
browser=$(jq '.[-1].id' "$work/answer")
[[ $browser =~ ^[0-9]+$ ]] || fail "the opened browser is not listed"

step "A replaced link opens nothing, and a removed browser is refused"
"$root/bin/open-game" --print >/dev/null
[[ $(exchange stranger) == 403 ]] || fail "a replaced link still worked"
expect 204 owner -X DELETE "$game/api/pairing/browsers/$browser"
expect 401 owner "$game/api/garden"

step "No token or cookie reached a log or the database"
docker compose logs --no-color >"$work/logs" 2>&1
! grep -qF -f "$work/secrets" "$work/logs" || fail "a token is in the logs"
docker compose exec -T postgres pg_dump -U garden --data-only garden >"$work/dump"
! grep -qF -f "$work/secrets" "$work/dump" || fail "a token is stored as it is"

passed=1
echo
echo "The bin/open-game rehearsal passed."
