import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms, point_on


def build(s):
    for k in range(s.count(12)):
        yaw = k * GOLDEN
        path = s.branch(ORIGIN, yaw, 1, .8, .012, .006, bend=.3)
        for side in (-1, 1):
            for j in range(5):
                s.blade(point_on(path, .3 + .14 * j), yaw + side * 1.3, .05, .16 - .02 * j, .05)


export_forms(build)
