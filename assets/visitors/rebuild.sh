#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/visitors
  mkdir -p "$out"
  for key in great_horned_owl northern_cardinal monarch \
    american_robin american_goldfinch black_capped_chickadee house_wren song_sparrow \
    dark_eyed_junco eastern_bluebird blue_jay eastern_screech_owl; do
    blender -b -t 2 --python-exit-code 1 --python "assets/visitors/$key.py"
    gltfpack -i /tmp/visitor.glb -o "$out/$key.glb" -cc -kn -km
  done
'
