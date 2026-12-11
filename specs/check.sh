#!/bin/sh
# Checks every spec, or the ones named, with TLC in Docker, then puts the state graphs the conformance tests replay
# where each config's GRAPH line says. The container sees only specs/; the copy into the code happens here.
set -eu
specs=$(cd "$(dirname "$0")" && pwd)
image=skyline-patch-tlc:1.7.4
docker build -q -t "$image" "$specs/tools" >/dev/null
rm -rf "$specs/.out"
docker run --rm --network none -u "$(id -u):$(id -g)" -v "$specs:/specs" -w /specs "$image" python3 tools/tlc.py "$@"
if [ -d "$specs/.out" ]; then
  cp -R "$specs/.out/." "$specs/.."
  rm -rf "$specs/.out"
fi
