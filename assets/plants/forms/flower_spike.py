import sys
from math import tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, UP, across, direction, export_forms, gray, point_on


def build(s):
    s.crown = Vector((0, 0, .3)), Vector((.45, .45, .6))
    s.shade = .7
    for k in range(18):
        a = k * GOLDEN
        inner = k / 17
        keep, tone = s.keep(), s.leaf_tone()
        if keep:
            s.card(direction(a) * .02 + UP * .02, direction(a, 1.2 + 1.6 * inner), UP, .42 - .08 * inner, .11,
                   "lance", segs=(4, 2), fold=.4, curl=.9, tone=tone, twist=s.jitter(.4))
    for k in range(7):
        a = k * tau / 7 + .3
        r = .04 + .06 * (k % 3)
        height = (.75 + .25 * ((k * 3) % 7) / 6) * (.62 if s.stage == "growing" else 1)
        heading = (UP * 6 + direction(a) * (r * 6)).normalized()
        base = direction(a) * .02
        spike = [base + heading * (height * t) for t in (0, .4, .7, 1)]
        dry = s.stage == "dormant"
        s.tube(spike, [.01, .008, .006, .004], sides=4, channel="stem" if dry else "leaf", palette=(.55, .85),
               cap=False)
        s.leaves_along(spike, 3, .12, .3, "lance", start=.12, end=.4, lift=.6, segs=(2, 2), fold=.3, curl=.3,
                       spin=a)
        side, up = across(heading)
        whorls = 11
        for w in range(whorls):
            t = .48 + .5 * w / (whorls - 1)
            at = point_on(spike, t)
            size = .075 * (1 - .55 * w / whorls)
            for f in range(4):
                b = f * tau / 4 + w * .8
                out = side * direction(b).x + up * direction(b).y
                if s.bloom and w < whorls - 3:
                    s.card(at + out * .006, (out + heading * .7).normalized(), heading + out * .3, size, size,
                           "floret", segs=(1, 2), fold=.4, curl=-.2, tone=gray(.82 + .18 * (w / whorls)),
                           channel="flower", bend=.35, light=out + heading * .5)
                elif dry:
                    if f % 2 == 0:
                        s.bud(at, (out + heading).normalized(), size * .5, size * .18, channel="stem", sides=3,
                              tone=(.6, .85))
                elif f % 2 == w % 2:
                    s.bud(at, (out * .5 + heading).normalized(), size * .55, size * .2,
                          channel="flower" if s.bloom else "leaf", sides=3, tone=(.6, .95))


def seedling(s):
    s.crown = Vector((0, 0, .3)), Vector((.5, .5, .5))
    for k in range(7):
        a = k * GOLDEN
        s.card(UP * .02, direction(a, 2 - .2 * k), UP, .75 - .05 * k, .18, "lance", segs=(3, 2), fold=.45,
               curl=.6, tone=gray(.9 + .02 * k))


export_forms(build, "flower_spike", seedling=seedling)
