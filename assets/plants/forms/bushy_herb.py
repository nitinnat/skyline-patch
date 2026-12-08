import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, export_forms


def build(s):
    for k in range(7):
        path = s.branch(ORIGIN, k * GOLDEN, 1.2, .85, .012, .006)
        s.leaves(path, s.count(6), .24, .16)
        if s.bloom:
            s.blossom(path[-1], .07)
        if s.fruit:
            s.ball(path[-2], .03)


export_forms(build, fruit=True)
