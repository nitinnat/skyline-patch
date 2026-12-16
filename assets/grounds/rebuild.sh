#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  out=frontend/public/models/grounds
  mkdir -p "$out"
  for key in beds door land; do
    BUILDING_GLB=/tmp/$key.glb PYTHONPATH=/repo/assets/decor blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/grounds/$key.py"
    gltfpack -i /tmp/$key.glb -o "$out/$key.glb" -cc -kn -km
  done
'
