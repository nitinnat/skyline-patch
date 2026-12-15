#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  if [ "$#" -eq 0 ]; then
    set -- hedge edging flower_border box_shrub flowering_shrub conifer ornamental_tree
  fi
  out=frontend/public/models/landscaping
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/piece.glb PYTHONPATH=/repo/assets/landscaping blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/landscaping/$key.py"
    gltfpack -i /tmp/piece.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
