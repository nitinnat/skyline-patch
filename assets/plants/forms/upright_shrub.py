import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, SEASONS, export_forms


def build(s):
    for k in range(8):
        path = s.branch(ORIGIN, k * GOLDEN, 1.6, .95, .015, .008)
        s.leaves(path, s.count(10), .22, .15)
        if s.bloom:
            s.blossom(path[-1], .055)
        if s.fruit:
            s.ball(path[-2], .032)


export_forms(build, fruit=True, seasons=SEASONS)
