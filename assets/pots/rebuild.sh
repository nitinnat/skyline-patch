#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/pots
  mkdir -p "$out"
  BUILDING_GLB=/tmp/pots.glb PYTHONPATH=/repo/assets/decor blender -b -t 2 --python-use-system-env --python-exit-code 1 --python assets/pots/pots.py
  gltfpack -i /tmp/pots.glb -o "$out/pots.glb" -cc -kn -km
'
