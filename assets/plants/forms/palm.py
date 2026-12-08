import sys
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms, point_on
from kit import UP


def build(s):
    crown = UP * .45
    s.stem([ORIGIN, UP * .22 + Vector((.02, 0, 0)), crown], .05, .035, sides=8)
    for k in range(s.count(10)):
        yaw = k * GOLDEN
        path = s.branch(crown, yaw, .35, .55, .008, .005, bend=.5)
        for side in (-1, 1):
            for j in range(6):
                s.blade(point_on(path, .25 + .12 * j), yaw + side * 1.4, -.25, .24 - .02 * j, .05, tone=.85)


export_forms(build)
