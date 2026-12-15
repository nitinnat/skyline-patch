#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  if [ "$#" -eq 0 ]; then
    set -- plant_stand side_table landscape braided_rug armchair floor_lamp dining_chair linen_curtains bookshelf coffee_table \
      dining_table round_mirror sofa kitchen_dresser striped_runner wall_clock blanket_chest butcher_block kitchen_stool wall_shelf
  fi
  out=frontend/public/models/furniture
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/piece.glb PYTHONPATH=/repo/assets/furniture blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/furniture/$key.py"
    gltfpack -i /tmp/piece.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
