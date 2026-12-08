#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
docker build -q -t skyline-visitor-tools assets/visitors
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" skyline-visitor-tools sh -eu -c '
  if [ "$#" -eq 0 ]; then set -- assets/plants/*.py assets/plants/forms/*.py; fi
  for source do
    [ -f "$source" ] || continue
    case "$source" in */kit.py|*/species.py) continue;; esac
    key=${source#assets/plants/}
    out=frontend/public/models/plants/${key%.py}
    raw=$(mktemp -d)
    mkdir -p "$out"
    PLANT_GLBS="$raw" PYTHONPATH=/repo/assets/plants blender -b -t 2 --python-use-system-env --python-exit-code 1 --python "$source"
    for model in "$raw"/*.glb; do
      gltfpack -i "$model" -o "$out/${model##*/}" -cc -vpf -vnf -km
    done
    rm -r "$raw"
  done
' rebuild "$@"
