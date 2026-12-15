#!/usr/bin/env bash
# Rehearses bin/open-game end to end on a throwaway Compose project with its own volumes: the built frontend server in
# front of the real backend. Reaching the laptop's port opens nothing, the link from bin/open-game opens the game in
# one browser once, that browser's cookie opens nothing without the key its page keeps, and no token reaches a log.
# No secret is an argument of a command: each goes to curl in a file. It only ever runs on a project whose name ends
# in "-test". It stops the containers it started and leaves the volumes. Host: bash 3.2, Docker Compose, jq and curl.
set -euo pipefail
umask 077

export COMPOSE_PROJECT_NAME=${LAPTOP_TEST_PROJECT:-skyline-laptop-test}
[[ $COMPOSE_PROJECT_NAME == *-test ]] || {
  echo "Refusing to rehearse on $COMPOSE_PROJECT_NAME: the project name must end in -test." >&2
  exit 1
}
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
export COMPOSE_FILE=$root/docker-compose.yml:$root/tests/backup/compose.yml:$root/tests/laptop/compose.yml
port=${LAPTOP_TEST_PORT:-5187}
game=http://localhost:$port
cookie=garden_laptop_$port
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

exchange() {
  printf '{"token":"%s"}' "$token" >"$work/link.json"
  status "$1" -X POST -H 'content-type: application/json' --data "@$work/link.json" "$game/api/pairing/laptop"
}

# A request as the opened browser's page sends it: with the key the exchange answered, as a header read from a file.
owner() {
  local wanted=$1
  shift
  expect "$wanted" owner -H "@$work/key" "$@"
}

# What an <img> sends: the cookies of a jar and a URL that ends in the page's pass, read from a file.
image() {
  printf 'url = "%s?pass=%s"\n' "$2" "$(cat "$work/pass")" >"$work/image"
  curl -s -o "$work/answer" -w '%{http_code}' -b "$work/$1" -K "$work/image"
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
wrong=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
token=$wrong
for tries in {1..15}; do
  [[ $(exchange stranger) == 403 ]] || fail "wrong try $tries at a link was not refused with 403"
done

step "bin/open-game makes a link that opens the game in one browser, once"
link=$("$root/bin/open-game" --print | tail -n 1)
[[ $link =~ ^$game/#laptop=([A-Za-z0-9_-]{43})$ ]] || fail "bin/open-game --print did not end with a link to $game"
token=${BASH_REMATCH[1]}
[[ $(exchange owner) == 201 ]] || fail "the link did not open the game at the first try, after fifteen wrong ones"
grep -q "^#HttpOnly_localhost.*$cookie" "$work/owner" || fail "the laptop's cookie is not HttpOnly or not named $cookie"
printf 'x-garden-laptop: %s\n' "$(jq -r .key "$work/answer")" >"$work/key"
{ echo "$token" && grep "$cookie" "$work/owner" | cut -f7 && cut -d' ' -f2 "$work/key"; } >"$work/secrets"
[[ $(grep -cE '^[A-Za-z0-9_-]{43}$' "$work/secrets") == 3 ]] || fail "the cookie and the key were not kept for the log check"
[[ $(sort -u "$work/secrets" | wc -l) -eq 3 ]] || fail "the link, the cookie and the key are not three different secrets"
[[ $(exchange stranger) == 403 ]] || fail "the link worked twice"
expect 401 stranger "$game/api/garden"
expect 403 stranger -X POST "$game/api/pairing/codes"

step "The opened browser has the laptop's rights"
owner 200 "$game/api/pairing"
[[ $(jq -c 'del(.read_pass)' "$work/answer") == '{"access":"local","on_laptop":true}' ]] || fail "the opened browser was told $(cat "$work/answer")"
jq -r .read_pass "$work/answer" >"$work/pass"
grep -qE '^[0-9]+\.[0-9a-f]{64}$' "$work/pass" || fail "the opened browser was given no pass for its images"
owner 201 -X POST "$game/api/pairing/codes"
owner 200 "$game/api/pairing/browsers"
# The volumes are kept between rehearsals, so earlier browsers may be listed too; the newest is last.
browser=$(jq '.[-1].id' "$work/answer")
[[ $browser =~ ^[0-9]+$ ]] || fail "the opened browser is not listed"

step "The cookie alone, as another port of localhost is sent it, opens nothing"
cp "$work/owner" "$work/thief"
expect 200 thief "$game/api/pairing"
[[ $(jq -c . "$work/answer") == '{"access":"none","on_laptop":true}' ]] || fail "a copied cookie was told $(cat "$work/answer")"
expect 401 thief "$game/api/garden"
expect 403 thief -X POST "$game/api/pairing/codes"
expect 403 thief "$game/api/pairing/ca.crt"
expect 401 thief -H "x-garden-laptop: $wrong" "$game/api/garden"
grep -q "$cookie" "$work/thief" || fail "a request without the key deleted the owner's cookie"
sed "s/$cookie/garden_laptop_5190/" "$work/owner" >"$work/renamed"
expect 401 renamed -H "@$work/key" "$game/api/garden"
grep -q garden_laptop_5190 "$work/renamed" || fail "another stack's cookie was deleted"

step "An image opens with the page's pass and the cookie, and with neither alone"
[[ $(image thief "$game/api/pairing/ca.crt") == 200 ]] || fail "the pass did not open a download for the opened browser"
[[ $(image stranger "$game/api/pairing/ca.crt") == 403 ]] || fail "the pass opened a download without the cookie"
[[ $(image thief "$game/api/garden") == 403 ]] || fail "the pass was taken for the game's own header"
[[ $(image thief "$game/media/00000000000000000000000000000000.png") == 404 ]] || fail "the pass did not reach the photos"
expect 401 thief "$game/media/00000000000000000000000000000000.png"
cat "$work/pass" >>"$work/secrets"

step "A replaced link opens nothing, and a removed browser is refused"
"$root/bin/open-game" --print >/dev/null
[[ $(exchange stranger) == 403 ]] || fail "a replaced link still worked"
owner 204 -X DELETE "$game/api/pairing/browsers/$browser"
owner 401 "$game/api/garden"
[[ $(image thief "$game/api/pairing/ca.crt") == 403 ]] || fail "a removed browser's pass still opened a download"

step "No token, cookie, key or pass reached a log or the database"
docker compose logs --no-color >"$work/logs" 2>&1
! grep -qF -f "$work/secrets" "$work/logs" || fail "a token is in the logs"
docker compose exec -T postgres pg_dump -U garden --data-only garden >"$work/dump"
! grep -qF -f "$work/secrets" "$work/dump" || fail "a token is stored as it is"

passed=1
echo
echo "The bin/open-game rehearsal passed."
