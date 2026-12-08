import sys
from math import cos, sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import ORIGIN, export_forms, gray
from kit import UP


def column(s, base, radius, height):
    base = Vector(base)
    path = [base + UP * (height * t) for t in (0, .25, .5, .75, 1)]
    s.channel("leaf").tube(path, [radius] * 5, (gray(.55), gray(.95)), 10, flutes=.08)
    for k in range(10):
        spot = Vector((cos(k * tau / 10), sin(k * tau / 10), 0)) * radius * 1.1
        for t in (.3, .65):
            s.ball(base + UP * (height * t) + spot, .012, channel="detail")


def build(s):
    column(s, ORIGIN, .12, 1)
    s.stem([Vector((.08, 0, .3)), Vector((.2, 0, .42))], .045, .045, sides=6, channel="leaf")
    column(s, (.2, 0, .42), .07, .45)
    if s.bloom:
        s.blossom(UP, .06, cup=.5)


export_forms(build)
