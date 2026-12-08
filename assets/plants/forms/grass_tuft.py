import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms, point_on
from kit import UP, direction


def build(s):
    count = s.count(18)
    for k in range(count):
        yaw = k * GOLDEN
        s.blade(direction(yaw, 0) * (.05 * ((k + .5) / count) ** .5), yaw, 1 + .6 * (k % 5) / 4, .9, .07, profile="strap", curl=.3)
    if not s.bloom:
        return
    for k in range(3):
        out = direction(k * 1.6, 0)
        path = [ORIGIN, out * .05 + UP * .5, out * .09 + UP]
        s.stem(path, .006, .004, sides=4)
        for t in (.6, .8, .95):
            s.blossom(point_on(path, t), .035, axis=out)


export_forms(build)
