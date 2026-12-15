#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/hero
  mkdir -p "$out"
  blender -b -t 2 --python-exit-code 1 --python assets/hero/hero.py
  gltfpack -i /tmp/hero.glb -o "$out/hero.glb" -cc -kn -km -vpf
'
