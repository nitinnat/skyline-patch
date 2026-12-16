#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  if [ "$#" -eq 0 ]; then
    set -- hedge edging flower_border box_shrub flowering_shrub conifer ornamental_tree lookout_bench mown_edge
  fi
  out=frontend/public/models/landscaping
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/piece.glb PYTHONPATH=/repo/assets/landscaping blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/landscaping/$key.py"
    gltfpack -i /tmp/piece.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
