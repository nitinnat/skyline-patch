import sys
from math import cos, pi, sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import SEASONS, export_forms, point_on
from kit import UP, direction


def build(s):
    for k in range(4):
        out = direction(k * tau / 4 + .4, 0)
        s.stem([out * .24, out * .06 + UP], .007, .006, sides=4)
    for t in (.3, .6, .85):
        r = .24 - .18 * t
        ring = [Vector((cos(i * tau / 12) * r, sin(i * tau / 12) * r, t)) for i in range(13)]
        s.stem(ring, .006, .006, sides=4)
    for v in range(2):
        vine = []
        for i in range(20):
            t = i / 19
            a = t * 5 * pi + v * pi
            r = .24 - .18 * t
            vine.append(Vector((cos(a) * r, sin(a) * r, .95 * t)))
        s.stem(vine, .007, .004, sides=4)
        s.leaves(vine, s.count(9), .2, .15, start=.05, lift=.1)
        if s.bloom:
            for t in (.35, .7):
                s.blossom(point_on(vine, t), .04)
        if s.fruit:
            s.ball(point_on(vine, .3), .03)


export_forms(build, fruit=True, seasons=SEASONS)
