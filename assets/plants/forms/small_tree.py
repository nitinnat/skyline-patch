import sys
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, SEASONS, export_forms, point_on
from kit import UP, direction


def build(s):
    top = Vector((0, 0, .4))
    s.stem([ORIGIN, Vector((-.01, 0, .2)), top], .035, .024, sides=7)
    for k in range(7):
        path = s.branch(top, k * GOLDEN, .8, .45, .016, .006, bend=.15)
        s.leaves(path, s.count(8), .2, .12, start=.3, lift=.2)
        twig = s.branch(point_on(path, .55), k * 1.7, 1, .16, .008, .003, bend=0)
        s.leaves(twig, s.count(2), .16, .1)
        if s.season == "blossom":
            for t in (.5, .85):
                s.blossom(point_on(path, t), .03)
        elif s.bloom:
            s.blossom(path[-1], .05)
        if s.fruit:
            s.ball(point_on(path, .85), .03)
        if s.season == "bare":
            s.bud(path[-1], path[-1] - path[-2], .008, .03, "stem")
    if s.season == "autumn":
        for k in range(6):
            s.blade(direction(k * GOLDEN, 0) * (.15 + .05 * k) + UP * .005, k * 2.1, 0, .14, .1)


export_forms(build, fruit=True, seasons=SEASONS)
