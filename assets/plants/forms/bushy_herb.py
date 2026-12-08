import sys
from math import pi
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, across, direction, export_forms, gray, point_on, tangent_on


def build(s):
    s.crown = Vector((0, 0, .5)), Vector((.5, .5, .5))
    for k in range(9):
        a = k * GOLDEN
        lean = .35 + .5 * (k / 8)
        length = .95 - .35 * (k / 8) + s.jitter(.05)
        heading = (UP + direction(a) * lean).normalized()
        path = [direction(a) * .02 + heading * (length * t) + direction(a) * (lean * .18 * t * t) for t in
                (0, .25, .5, .75, 1)]
        s.tube(path, [.014, .011, .009, .007, .005], sides=4, channel="leaf", palette=(.6, .8), cap=False)
        s.leaves_along(path, 6, .28, .62, "oval", start=.15, end=.85, lift=.35, opposite=True, shrink=.4,
                       segs=(3, 2), fold=.4, curl=.6, spin=a)
        tip, tangent = path[-1], tangent_on(path, 1)
        for j in range(3):
            out = direction(a + j * 2.1, 1.6)
            if s.keep(1):
                s.card(tip - tangent * .02, (out + tangent).normalized(), UP, .11, .07, "oval", segs=(2, 2),
                       fold=.5, curl=.3, tone=gray(1), light=out + UP)
        if s.bloom:
            side, up = across(tangent)
            for w in range(5):
                at = tip + tangent * (.02 + .035 * w)
                for f in range(3):
                    out = side * direction(f * 2.1 + w).x + up * direction(f * 2.1 + w).y
                    s.card(at, (out + tangent * .6).normalized(), tangent, .04 - .005 * w, .04 - .005 * w,
                           "floret", segs=(1, 1), fold=0, curl=0, tone=gray(1), channel="flower", bend=.3,
                           light=out + tangent)
            s.bud(tip + tangent * .18, tangent, .03, .008, sides=4)
        if s.fruit and k % 2 == 0:
            for f in range(3):
                s.ball(point_on(path, .75) + direction(a + f * 2.1) * .04 - UP * .02, .022, sides=6, rings=4)


export_forms(build, "bushy_herb", fruit=True)
