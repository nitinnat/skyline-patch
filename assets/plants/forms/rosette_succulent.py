import sys
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms
from kit import UP


def build(s):
    count = s.count(26)
    for k in range(count):
        inner = (k + .5) / count
        s.blade(UP * (.05 + .3 * inner), k * GOLDEN, .3 + 1.1 * inner, .55 * (1 - .5 * inner), .16 * (1 - .4 * inner), curl=.05)
    if s.bloom:
        top = Vector((.04, .02, 1))
        s.stem([ORIGIN, Vector((.02, .01, .5)), top], .012, .008, sides=4)
        s.blossom(top, .07)


export_forms(build)
