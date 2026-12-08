import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, SEASONS, export_forms, point_on


def build(s):
    for k in range(6):
        path = s.branch(ORIGIN, k * GOLDEN, 1, .72, .014, .007)
        s.leaves(path, s.count(8), .26, .2)
        if s.bloom:
            s.blossom(path[-1], .045)
        if s.fruit:
            for t in (.55, .85):
                s.ball(point_on(path, t), .034)


export_forms(build, fruit=True, seasons=SEASONS)
