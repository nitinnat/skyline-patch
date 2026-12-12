import sys
from math import sin, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import UP, direction, export_forms, gray, point_on, rgb, tangent_on

CANE = rgb("c9a46a")
TWINE = rgb("d8cba8")


def truss(s, start, heading, count, fruit):
    stalk = [start, start + heading * .05 - UP * .02, start + heading * .1 - UP * .06]
    s.tube(stalk, [.005, .004, .003], sides=3, channel="leaf", palette=(.55, .75), cap=False)
    for j in range(count):
        at = point_on(stalk, .35 + .65 * j / max(count - 1, 1)) + direction(j * 2.3, 0) * .03 - UP * .03
        if fruit:
            s.ball(at - UP * .02, .038 - .004 * j, sides=8, rings=5, squash=.9, tone=(.74, 1))
            s.card(at + UP * .012, direction(j, 1.5), UP, .026, .026, "blossom", segs=(1, 1), fold=0, curl=0,
                   tone=(.3, .48, .2), channel="detail", light=UP)
        else:
            s.flower(at, -UP + heading * .5, .032, petals=5, cell="tepal", cup=-.3, curl=-.6, width=.45,
                     segs=(1, 2), heart=.3)


def build(s):
    s.crown = Vector((0, 0, .5)), Vector((.4, .4, .55))
    cane = [Vector((.045, -.05, -.02)), Vector((.045, -.05, 1.06))]
    s.tube(cane, [.014, .011], sides=6, channel="detail", palette=(.75, 1), cap=True, color=CANE)
    for z in (.3, .62):
        loop = [Vector((.045 + .03 * direction(i * tau / 8).x, -.035 + .03 * direction(i * tau / 8).y, z))
                for i in range(9)]
        s.tube(loop, [.004] * 9, sides=3, channel="detail", palette=(.8, 1), cap=False, color=TWINE)
    main = [Vector((sin(i * 1.7) * .025, .01 * i, .95 * i / 7)) for i in range(8)]
    s.tube(main, [.022 - .0016 * i for i in range(8)], sides=6, channel="leaf", palette=(.55, .8))
    s.leaves_along(main, 24, .62, .74, "compound", start=.05, end=.97, lift=.25, shrink=.4, segs=(4, 2),
                   fold=.25, curl=.9, droop=.2)
    for k, t in enumerate((.1, .2, .3, .4, .5, .6, .7, .8, .88)):
        start = point_on(main, t)
        a = k * 2.4 + .6
        long = .2 + .14 * (1 - t)
        shoot = [start, start + direction(a, .8) * long * .5, start + direction(a, 1.1) * long]
        s.tube(shoot, [.009, .007, .004], sides=4, channel="leaf", palette=(.55, .8))
        s.leaves_along(shoot, 4, .46, .74, "compound", start=.25, lift=.3, shrink=.2, segs=(4, 2), fold=.25,
                       curl=.8, droop=.15, spin=a)
        heading = direction(a + 1.6)
        if k % 2 and s.fruit:
            truss(s, point_on(main, t + .06), heading, 4, True)
        elif k % 2 and s.bloom:
            truss(s, point_on(main, t + .06), heading, 3, False)
        elif s.stage == "growing" and k % 2:
            s.bud(point_on(main, t + .06) + heading * .05, heading - UP, .03, .008, channel="leaf", sides=4)
    if s.fruit:
        for k, t in enumerate((.3, .66)):
            truss(s, point_on(main, t), direction(k * 3 + 2.2), 3, False)
    tip, tangent = main[-1], tangent_on(main, 1)
    for j in range(3):
        s.card(tip, (tangent + direction(j * 2.1, .5)).normalized(), UP, .13, .08, "compound", segs=(2, 2),
               fold=.3, curl=.4, tone=gray(1))


export_forms(build, "staked_vine", fruit=True)
