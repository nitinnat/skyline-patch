#!/usr/bin/env bash
# Runs bin/check-stack against canned Docker answers (tests/stack/built.json, taken from a built stack): first as
# they are, then with one thing wrong at a time. It starts no container; the stand-ins for docker and curl in fake/
# fail on any call that is not one of the check's reads.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export PATH=$here/fake:$PATH STACK_FACTS=$work/facts.json
failed=0

# A name, a jq change to the built stack's facts, and the one difference the check must then report. With no
# difference named, the check must pass.
expect() {
  local output status=0 reported
  jq "$2" "$here/built.json" >"$STACK_FACTS"
  output=$("$here/../../bin/check-stack" 2>&1) || status=$?
  reported=$(grep '^DIFFERS: ' <<<"$output" || true)
  if [[ -z ${3:-} && $status == 0 && -z $reported && $output == *"is the built stack"* ]] ||
    [[ -n ${3:-} && $status == 1 && $reported == "DIFFERS: $3" && $output == *"NOT the built stack: 1 differences"* ]]; then
    echo "ok   $1"
  else
    echo "FAIL $1: exit status $status, wanted ${3:-no difference}, got:"
    echo "$output"
    failed=1
  fi
}

frontend='.containers.frontend[0]'
backend='.containers.backend[0]'
source_mount='{Type: "bind", Source: "/game/src", Destination: "/app"}'

expect "a built stack" .
expect "a built stack kept on the laptop" \
  '.config.services.frontend.ports[1].host_ip = "127.0.0.1" | '"$frontend"'.HostConfig.PortBindings["5174/tcp"][0].HostIp = "127.0.0.1" | .secrets = ["ingress-secret"]'
expect "a built stack offered on one address" \
  '.config.services.frontend.ports[1].host_ip = "192.168.1.20" | '"$frontend"'.HostConfig.PortBindings["5174/tcp"][0].HostIp = "192.168.1.20" | .headers["https://192.168.1.20:5181/"] = .headers["https://127.0.0.1:5181/"]'

# `docker compose config --hash` never gives the hash `up` labels a container with when its environment comes from
# an env_file, so only `up`'s own plan may say whether the backend is current.
expect "a backend whose environment comes from .env" \
  ".config.services.backend.environment = {DATABASE_URL: \"postgresql://stand-in\"} | $backend.Config.Labels[\"com.docker.compose.config-hash\"] = \"one config --hash does not give\""

expect "no frontend container" 'del(.containers.frontend)' "frontend has no container"
expect "a stopped backend" "$backend.State.Status = \"exited\"" "backend is exited, not running"
expect "a container from another configuration" \
  ".plan[1].text = \"Recreate\" | $backend.Config.Labels[\"com.docker.compose.project.config_files\"] = \"/game/docker-compose.yml,/game/docker-compose.override.yml\"" \
  "backend was not created from what docker-compose.yml and .env give now (it came from /game/docker-compose.yml,/game/docker-compose.override.yml)"
expect "a dry run that fails" 'del(.plan)' "docker compose up -d --dry-run failed, so whether it would recreate a container is unknown"
expect "a container older than the last build" "$frontend.Image = \"sha256:older\"" "frontend does not run the image of the last build"
expect "a stack that was never built" 'del(.images["game-backend"])' "backend does not run the image of the last build (there is none)"
expect "the source tree mounted on the backend" "$backend.Mounts += [$source_mount]" "backend mounts /game/src from the laptop at /app"
expect "the source tree mounted on the frontend" "$frontend.Mounts += [$source_mount]" "frontend mounts /game/src from the laptop at /app"
expect "a backend that reloads" "$backend.Config.Cmd[2] += \" --reload\"" "backend reloads its code when a file changes (--reload)"
expect "a published backend" "$backend.HostConfig.PortBindings = {\"8000/tcp\": [{HostIp: \"\", HostPort: \"8000\"}]}" "backend publishes a port"
expect "the dev server" "$frontend.Config.Cmd = [\"npx\", \"vite\", \"--host\", \"0.0.0.0\"]" 'frontend runs "npx vite --host 0.0.0.0", not the built game'"'"'s server'
expect "a writable frontend" "$frontend.HostConfig.ReadonlyRootfs = false" "frontend has a writable root filesystem"
expect "a frontend with capabilities" "$frontend.HostConfig.CapDrop = null" "frontend keeps its Linux capabilities"
expect "a frontend that may gain privileges" "$frontend.HostConfig.SecurityOpt = null" "frontend may gain new privileges"
expect "a network port the settings do not give" \
  "$frontend.HostConfig.PortBindings[\"5174/tcp\"][0].HostIp = \"192.168.1.20\" | .headers[\"https://192.168.1.20:5181/\"] = .headers[\"https://127.0.0.1:5181/\"]" \
  "frontend publishes 127.0.0.1:5180->5173/tcp, 192.168.1.20:5181->5174/tcp, where docker-compose.yml and .env give 0.0.0.0:5181->5174/tcp, 127.0.0.1:5180->5173/tcp"
expect "no laptop secret" '.secrets -= ["ingress-secret"]' "frontend has no laptop secret, so the laptop's browser is treated as an unpaired phone"
expect "a network port with no certificate" '.secrets = ["ingress-secret"]' \
  "the network port is published beyond the laptop with no certificate to serve it: set LAN_HOSTS in .env for phones, or LAN_BIND=127.0.0.1 for none"
expect "a laptop port that does not answer" 'del(.headers["http://127.0.0.1:5180/"])' "the laptop port does not answer"
expect "no content security policy on the laptop port" '.headers["http://127.0.0.1:5180/"] -= ["Content-Security-Policy"]' "the laptop port answers without content-security-policy"
expect "no framing header on the network port" '.headers["https://127.0.0.1:5181/"] -= ["X-Frame-Options"]' "the network port answers without x-frame-options"
expect "a database behind the code" '.head = "0025"' "the database is at schema revision 0024 and the backend's code at 0025"
expect "an unreadable schema revision" '.revision = ""' "the schema revision of the database or of the backend's code could not be read"

# The laptop port on every interface is two differences: it is wrong in itself, and it is not what the settings give.
jq "$frontend.HostConfig.PortBindings[\"5173/tcp\"][0].HostIp = \"\"" "$here/built.json" >"$STACK_FACTS"
if output=$("$here/../../bin/check-stack" 2>&1) || [[ $output != *"DIFFERS: frontend does not publish the laptop port on 127.0.0.1 alone"* ]]; then
  echo "FAIL the laptop port on every interface:"
  echo "$output"
  failed=1
else
  echo "ok   the laptop port on every interface"
fi

[[ $failed == 0 ]] || exit 1
echo "PASSED"
