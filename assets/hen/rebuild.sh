#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
. assets/tools-image.sh
docker run --rm -e PYTHONDONTWRITEBYTECODE=1 -v "$PWD:/repo" "$image" sh -eu -c '
  out=frontend/public/models/hen
  mkdir -p "$out"
  blender -b -t 2 --python-exit-code 1 --python assets/hen/hen.py
  gltfpack -i /tmp/hen.glb -o "$out/hen.glb" -cc -kn -km -vpf
'
