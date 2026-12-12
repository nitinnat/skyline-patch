#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/yards
  mkdir -p "$out"
  BUILDING_GLB=/tmp/balcony.glb PYTHONPATH=/repo/assets/decor blender -b -t 2 --python-use-system-env --python-exit-code 1 --python assets/yards/balcony.py
  gltfpack -i /tmp/balcony.glb -o "$out/balcony.glb" -cc -kn -km
'
