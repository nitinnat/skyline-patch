import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms
from kit import UP, direction


def build(s):
    count = s.count(14)
    for k in range(count):
        s.blade(ORIGIN, k * GOLDEN, .35 + .6 * (k + .5) / count, .36, .14)
    if not s.bloom:
        return
    for k in range(9):
        out = direction(k * GOLDEN, 0)
        top = out * (.08 + .1 * (k % 3) / 2) + UP * (.7 + .25 * ((k * 5) % 4) / 3)
        s.stem([ORIGIN, out * .05 + UP * top.z * .5, top], .006, .004, sides=4)
        s.blossom(top, .09)


export_forms(build)
