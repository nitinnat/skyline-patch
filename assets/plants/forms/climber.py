import sys
from math import cos, pi, sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, SEASONS, UP, direction, export_forms, gray, point_on, rgb, tangent_on

WOOD = rgb("a98458")


def frame(z):
    half = .24 - .17 * z
    return [Vector((x * half, y * half, z)) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1), (1, 1))]


def build(s):
    s.crown = Vector((0, 0, .55)), Vector((.36, .36, .6))
    s.shade = .5
    for corner in range(4):
        leg = [frame(0)[corner] - UP * .02, frame(1.04)[corner]]
        s.tube(leg, [.013, .009], sides=4, channel="detail", palette=(.7, 1), cap=True, color=WOOD)
    for z in (.3, .62, .9):
        s.tube(frame(z), [.007] * 5, sides=4, channel="detail", palette=(.65, .95), cap=False, color=WOOD)
    s.dome(Vector((0, 0, 1.04)), UP, .03, (rgb("c49a68"), rgb("8a6a44")), sides=6)
    tips = []
    woody = s.season == "bare"
    for v in range(3):
        vine = []
        for i in range(22):
            t = i / 21
            a = t * 3.2 * pi + v * tau / 3
            r = .24 - .16 * t + .03
            vine.append(Vector((cos(a) * r, sin(a) * r, 1.0 * t)))
        s.tube(vine, [.012 - .008 * i / 21 for i in range(22)], sides=4,
               channel="stem" if woody else "leaf", palette=(.55, .8), cap=False)
        for i in range(24):
            t = .04 + .94 * i / 23
            at, tangent = point_on(vine, t), tangent_on(vine, t)
            out = Vector((at.x, at.y, 0)).normalized()
            side = tangent * (1 if i % 2 else -1)
            facing = (out + UP * .35).normalized()
            hang = (side * .6 + out * .7 - UP * .35).normalized()
            size = .15 + .03 * (i % 3) - .04 * t
            keep, tone = s.keep(), s.leaf_tone()
            if keep:
                s.card(at - out * .01, hang, facing, size, size * .8, "heart", segs=(3, 2), fold=.3, curl=.4,
                       tone=tone, light=facing * .6 + s.outward(at).normalized() * .4, bend=.55)
            if i % 4 == 1:
                tips.append((at + out * .05, out, tangent))
        tendril = [vine[-1] + Vector((.06 * cos(b), .06 * sin(b), .02 * b)) * (1 - b / 12) for b in range(10)]
        s.tube(tendril, [.003] * 10, sides=3, channel="stem" if woody else "leaf", palette=(.6, .85), cap=False)
    for i, (at, out, tangent) in enumerate(tips):
        if s.season == "bare":
            s.bud(at - out * .04, out, .015, .006, channel="stem", sides=3, tone=(.5, .75))
        elif s.season == "blossom":
            s.flower(at, out + UP * .3, .05, petals=5, segs=(1, 2), cup=.4, heart=.25, spin=i)
        elif s.bloom and (not s.fruit or i % 2):
            s.flower(at, out + UP * .4, .055, petals=5, segs=(2, 2), cup=.75, curl=-.6, width=.72, heart=.22,
                     spin=i)
        if s.fruit and i % 3 == 0:
            for b in range(6):
                s.ball(at - UP * (.03 + .022 * (b // 2)) + direction(b * 2.4) * .016 * (1 - b / 7), .019,
                       sides=6, rings=4, tone=(.7, 1))
    if s.season == "autumn":
        for k in range(6):
            a = k * tau / 6 + .4
            s.card(direction(a) * .3 + UP * .004, direction(a + 1.2, -.05), UP, .08, .065, "heart", segs=(1, 2),
                   fold=.1, curl=0, tone=s.leaf_tone(), light=UP, bend=.2)


export_forms(build, "climber", fruit=True, seasons=SEASONS)
