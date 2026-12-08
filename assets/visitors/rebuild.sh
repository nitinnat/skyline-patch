#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/visitors
  mkdir -p "$out"
  for key in great_horned_owl northern_cardinal monarch honeybee bumblebee flower_fly green_darner; do
    blender -b -t 2 --python-exit-code 1 --python "assets/visitors/$key.py"
    gltfpack -i /tmp/visitor.glb -o "$out/$key.glb" -cc -kn -km
  done
'
