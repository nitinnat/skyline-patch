#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  if [ "$#" -eq 0 ]; then
    set -- tuft clover pebble daisy buttercup bluebell tall shrub \
      coneflower susan blanket blazingstar penstemon lupine milkweed showymilkweed bergamot aster poppy clarkia columbine flax yarrow rosette seedhead \
      pickerelweed iris cardinal lobelia arrowhead marigold yerbamansa reeds
  fi
  out=frontend/public/models/meadow
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/detail.glb PYTHONPATH=/repo/assets/meadow blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/meadow/$key.py"
    gltfpack -i /tmp/detail.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
