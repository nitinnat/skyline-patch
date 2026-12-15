#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  if [ "$#" -eq 0 ]; then set -- cottage shed shop greenhouse; fi
  out=frontend/public/models/interiors
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/room.glb PYTHONPATH=/repo/assets/interiors blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/interiors/$key.py"
    gltfpack -i /tmp/room.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
