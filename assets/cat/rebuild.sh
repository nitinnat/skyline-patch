#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/cat
  mkdir -p "$out"
  blender -b -t 2 --python-exit-code 1 --python assets/cat/cat.py
  gltfpack -i /tmp/cat.glb -o "$out/cat.glb" -cc -kn -km -vpf
'
