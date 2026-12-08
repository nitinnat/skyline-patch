import sys
from math import tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, SEASONS, UP, direction, export_forms, gray, point_on, tangent_on


def cane(start, heading, length, bow, steps=4):
    return [start + heading * (length * t) + bow * (length * t * t) for t in (i / steps for i in range(steps + 1))]


def build(s):
    s.crown = Vector((0, 0, .6)), Vector((.48, .48, .45))
    s.shade = .5
    tips = []
    for k in range(7):
        a = k * tau / 7 + s.jitter(.3)
        heading = (UP * 2.6 + direction(a)).normalized()
        main = cane(direction(a) * .03, heading, .8 + s.jitter(.08), direction(a) * .22)
        s.tube(main, [.022, .017, .013, .01, .007], sides=5, palette=(.7, 1))
        paths = [main]
        for t, turn in ((.45, .9), (.68, -.9)):
            start = point_on(main, t)
            twig = cane(start, (tangent_on(main, t) + direction(a + turn) * .9).normalized(), .3 + s.jitter(.04),
                        UP * .25, steps=3)
            s.tube(twig, [.009, .007, .005, .003], sides=4, palette=(.7, .95))
            paths.append(twig)
        for path in paths:
            s.leaves_along(path, 6 if path is main else 4, .22, .55, "serrate", start=.35 if path is main else .15,
                           lift=.6, shrink=.3, segs=(2, 2), fold=.35, curl=.5, spin=a)
            tip, tangent = path[-1], tangent_on(path, 1)
            tips.append((tip, tangent))
            bias = s.outward(tip).normalized()
            for j in range(6):
                out = direction(j * GOLDEN * 2 + a, .5 - .15 * (j % 3))
                keep, tone = s.keep(), s.leaf_tone()
                if keep:
                    forward = (out + tangent).normalized()
                    s.card(tip - forward * .08, forward, UP + out * .4, .27, .21, "spray", segs=(2, 2), fold=.25,
                           curl=.45, twist=s.jitter(.6), tone=tone, light=out * .5 + bias * .5, bend=.6)
    if s.season == "bare":
        for tip, tangent in tips:
            for j in range(3):
                twig = [tip, tip + (tangent + direction(j * 2.1, .4)).normalized() * .07]
                s.tube(twig, [.003, .002], sides=3, palette=(.6, .85))
                s.bud(twig[-1], twig[-1] - twig[0], .014, .005, channel="stem", sides=3, tone=(.5, .75))
    elif s.season == "blossom":
        for tip, tangent in tips:
            for j in range(5):
                out = direction(j * 2.4 + tip.x * 9, .4)
                at = tip - tangent * (.04 * j) + out * .04
                s.card(at, (out + tangent * .5).normalized(), out + UP * .3, .06, .06, "blossom", segs=(1, 2),
                       fold=.5, curl=0, tone=gray(.88 + .12 * (j % 2)), channel="flower", light=out, bend=.4)
    elif s.bloom:
        for i, (tip, tangent) in enumerate(tips):
            if s.fruit and i % 3:
                continue
            s.flower(tip + tangent * .03, tangent + UP * .4, .065, petals=5, segs=(2, 2), heart=.22, cup=.35)
    if s.fruit:
        for i, (tip, tangent) in enumerate(tips):
            if i % 3 == 1:
                for f in range(2):
                    s.ball(tip - tangent * .1 + direction(i + f * 2.5) * .035 - UP * .03, .03, sides=6, rings=4)
    if s.season == "autumn":
        for k in range(7):
            a = k * 2.4
            at = direction(a) * (.12 + .06 * (k % 3)) + UP * .004
            s.card(at, direction(a + 1.4, -.05), UP, .07, .045, "serrate", segs=(1, 2), fold=.1, curl=0,
                   tone=s.leaf_tone(), light=UP, bend=.2)


export_forms(build, "upright_shrub", fruit=True, seasons=SEASONS)
