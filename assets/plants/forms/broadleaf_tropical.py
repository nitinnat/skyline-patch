import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms
from kit import UP, direction


def build(s):
    for k in range(s.count(8)):
        yaw = k * GOLDEN
        out = direction(yaw, 0)
        end = out * .26 + UP * .6
        s.stem([ORIGIN, out * .05 + UP * .3, end], .012, .008, sides=5)
        s.blade(end, yaw, -.1, .4, .2)
    if s.bloom:
        for k in range(2):
            s.blossom(UP + direction(k * 3, 0) * .08, .07)


export_forms(build)
