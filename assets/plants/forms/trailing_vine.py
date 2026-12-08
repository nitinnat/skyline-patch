import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, export_forms, point_on
from kit import UP, direction


def build(s):
    for k in range(5):
        out = direction(k * GOLDEN, 0)
        path = [UP * (.85 - .19 * i) + out * (.1 + .08 * i) for i in range(5)]
        s.stem(path, .006, .004, sides=4)
        s.leaves(path, s.count(6), .14, .1, start=.1, profile="heart", lift=-.1)
        if s.bloom:
            s.blossom(point_on(path, .5), .035, axis=out)


export_forms(build)
