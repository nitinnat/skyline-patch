import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms
from kit import UP, direction


def build(s):
    for k in range(s.count(5)):
        s.blade(ORIGIN, k * GOLDEN, 2, .85, .1)
    if s.stage == "growing":
        return
    for k in range(2):
        out = direction(k * 3 + .5, 0)
        top = out * .03 + UP * (1 - .12 * k)
        s.stem([ORIGIN, out * .01 + UP * top.z * .5, top], .008, .007, sides=5)
        if s.bloom:
            s.blossom(top, .11, cup=.5)


export_forms(build)
