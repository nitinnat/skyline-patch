#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  if [ "$#" -eq 0 ]; then
    set -- fence stepping_stone flower_bed signpost barrel lantern bench well mailbox garden_chair watering_can_stand \
      frosted_evergreen brazier woodpile blossom_planter birdhouse bulb_basket beehive \
      garden_table picnic_blanket large_planter bird_feeder raised_bed henhouse adirondack_chair wind_chime \
      nest_box bee_hotel log_pile winter_feeder \
      potting_bench lamp_post bird_table string_lights pond sundial_planter \
      deck_chair hammock citrus_crate pumpkin_stack leaf_pile wheelbarrow \
      heron_statue armillary pergola fountain gazebo porch_swing hammock_stand trial_stake \
      garden_barrow bistro_set bird_bath trough_planter trellis_arch lantern_trio parasol sundial fire_pit sky_watch \
      moth_sheet beeswax_candles
  fi
  out=frontend/public/models/decor
  mkdir -p "$out"
  for key do
    BUILDING_GLB=/tmp/piece.glb PYTHONPATH=/repo/assets/decor blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "assets/decor/$key.py"
    gltfpack -i /tmp/piece.glb -o "$out/$key.glb" -cc -kn -km
  done
' rebuild "$@"
