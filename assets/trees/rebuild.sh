#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  out=frontend/public/models/trees
  raw=$(mktemp -d)
  mkdir -p "$out"
  if [ "$#" -eq 0 ]; then set -- broadleaf conifer fruit_tree native_shrub; fi
  for kind do
    TREE_GLBS="$raw" PYTHONPATH=/repo/assets/trees:/repo/assets/plants/forms/_sculpt blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/trees/$kind.py"
    gltfpack -i "$raw/$kind.glb" -o "$out/$kind.glb" -cc -vpf -vnf -vtf -kn
  done
' rebuild "$@"
