import sys
from math import cos, pi, sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import UP, across, direction, export_forms, gray, rgb

SPINE = rgb("f3ead2")
WOOL = rgb("efe6cf"), rgb("cbbd9c")


def column(s, base, axis, height, radius, ribs, rings, *, areoles=9):
    axis = Vector(axis).normalized()
    profile = []
    for k in range(rings):
        t = k / (rings - 1)
        top = max(0, (t - .78) / .22)
        profile.append((height * (t - .045 * top ** 2), radius * (1 - top ** 2.2) ** .5 * (1 + .06 * (1 - t))
                        + 1e-4))

    def ridge(a):
        return abs(cos(a * ribs / 2)) ** .8

    s.lathe(base, axis, profile, sides=ribs * 4, channel="leaf", cell="solid",
            radius=lambda t, a: .84 + .16 * ridge(a),
            tone=lambda t, a: gray((.66 + .34 * ridge(a)) * (.82 + .18 * t)))
    side, up = across(axis)
    for r in range(ribs):
        a = (r + .5 * 0) * tau / ribs
        out = side * cos(a) + up * sin(a)
        for j in range(areoles):
            t = (j + .5 + .5 * (r % 2)) / (areoles + .5) * .92
            h, w = profile[0][0], 0
            for (h0, w0), (h1, w1) in zip(profile, profile[1:]):
                if h0 <= height * t <= h1:
                    f = (height * t - h0) / max(h1 - h0, 1e-6)
                    h, w = height * t, w0 + (w1 - w0) * f
            at = Vector(base) + axis * h + out * (w + .004)
            s.card(at - axis * .035, axis, out, .07, .07, "spines", segs=(1, 1), fold=0, curl=0,
                   tone=SPINE, channel="detail", light=out, bend=.3)
    s.dome(Vector(base) + axis * (height * .975), axis, radius * .32, WOOL, sides=6)


def build(s):
    s.crown = Vector((0, 0, .5)), Vector((.4, .4, .6))
    s.shade = .8
    column(s, Vector((0, 0, -.02)), UP, 1, .16, 10, 13)
    arms = [(.9, .42, .5), (-2.3, .3, .38)] if s.stage != "growing" else [(.9, .42, .38)]
    for yaw, at, length in arms:
        out = direction(yaw)
        start = out * .12 + UP * at
        elbow = out * .27 + UP * (at + .05)
        s.tube([start, out * .2 + UP * at, elbow], [.075, .072, .07], sides=16, channel="leaf", palette=(.7, .95),
               cap=False)
        column(s, elbow - UP * .03, UP + out * .08, length, .085, 8, 9, areoles=5)
    if s.bloom:
        for k in range(3):
            a = k * tau / 3 + .4
            at = direction(a) * .07 + UP * .95
            axis = (UP + direction(a) * .5).normalized()
            s.flower(at, axis, .08, petals=9, cell="tepal", cup=.95, curl=.4, width=.45, segs=(2, 2), heart=0,
                     spin=a)
            s.flower(at + axis * .01, axis, .06, petals=7, cell="tepal", cup=1.2, curl=.3, width=.5,
                     segs=(1, 2), heart=.3, spin=a + .4)


def seedling(s):
    s.crown = Vector((0, 0, .5)), Vector((.5, .5, .6))
    s.shade = .8
    column(s, Vector((0, 0, -.02)), UP, .85, .38, 8, 9, areoles=4)


export_forms(build, "column_cactus", seedling=seedling)
