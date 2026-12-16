#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  out=frontend/public/models/broods
  mkdir -p "$out"
  for key in monarch cabbage_white painted_lady red_admiral clouded_sulphur eastern_tiger_swallowtail; do
    blender -b -t 2 --python-exit-code 1 --python assets/broods/broods.py -- "$key"
    gltfpack -i /tmp/visitor.glb -o "$out/$key.glb" -cc -kn -km
  done
'
