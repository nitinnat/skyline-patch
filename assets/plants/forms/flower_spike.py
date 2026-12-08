import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms, point_on
from kit import UP, direction


def build(s):
    for k in range(s.count(12)):
        s.blade(ORIGIN, k * GOLDEN, .8, .42, .06)
    if s.stage == "growing":
        return
    for k in range(5):
        out = direction(k * 1.3, 0)
        path = [ORIGIN, out * .04 + UP * .4, out * .1 + UP * .8]
        s.stem(path, .008, .005, sides=4)
        if s.bloom:
            for t in (.45, .6, .75, .9):
                s.blossom(point_on(path, t) + out * .02, .045, axis=out)


export_forms(build)
