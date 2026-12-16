#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  if [ "$#" -eq 0 ]; then set -- press rack frame; fi
  out=frontend/public/models/workshop
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/piece.glb PYTHONPATH=/repo/assets/furniture blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/workshop/$key.py"
    gltfpack -i /tmp/piece.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
