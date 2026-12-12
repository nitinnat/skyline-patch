#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  if [ "$#" -eq 0 ]; then
    set -- tuft clover pebble daisy buttercup bluebell tall shrub
  fi
  out=frontend/public/models/meadow
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/detail.glb PYTHONPATH=/repo/assets/meadow blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/meadow/$key.py"
    gltfpack -i /tmp/detail.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
