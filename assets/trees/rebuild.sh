#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  out=frontend/public/models/trees
  raw=$(mktemp -d)
  mkdir -p "$out"
  for kind in broadleaf conifer fruit_tree; do
    TREE_GLBS="$raw" PYTHONPATH=/repo/assets/trees blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/trees/$kind.py"
    gltfpack -i "$raw/$kind.glb" -o "$out/$kind.glb" -cc -vpf -vnf -kn
  done
'
