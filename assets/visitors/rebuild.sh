#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  out=frontend/public/models/visitors
  mkdir -p "$out"
  for key in great_horned_owl northern_cardinal monarch \
    american_robin american_goldfinch black_capped_chickadee house_wren song_sparrow \
    dark_eyed_junco eastern_bluebird blue_jay eastern_screech_owl \
    eastern_tiger_swallowtail cabbage_white red_admiral painted_lady clouded_sulphur spring_azure mourning_cloak \
    luna_moth rosy_maple_moth miller_moth winter_moth \
    honeybee bumblebee flower_fly green_darner \
    house_wren_fledgling eastern_bluebird_fledgling black_capped_chickadee_fledgling mason_bee \
    eastern_cottontail eastern_chipmunk gray_squirrel american_toad green_frog common_eastern_firefly \
    io_moth polyphemus_moth five_spotted_hawk_moth isabella_tiger_moth big_brown_bat eastern_red_bat deer_mouse \
    ruby_throated_hummingbird yellow_rumped_warbler white_throated_sparrow cedar_waxwing canada_goose; do
    blender -b -t 2 --python-exit-code 1 --python "assets/visitors/$key.py"
    gltfpack -i /tmp/visitor.glb -o "$out/$key.glb" -cc -kn -km
  done
'
