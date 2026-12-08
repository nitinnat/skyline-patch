import sys
from math import tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, SEASONS, UP, direction, export_forms, gray, point_on, tangent_on


def build(s):
    s.crown = Vector((0, 0, .42)), Vector((.56, .56, .48))
    s.shade = .5
    tips = []
    for k in range(10):
        a = k * GOLDEN
        lean = .5 + .9 * (k / 9)
        length = .78 - .2 * (k / 9) + s.jitter(.05)
        heading = (UP + direction(a) * lean).normalized()
        path = [direction(a) * .02 + heading * (length * t) - UP * (.12 * lean * t * t) for t in (0, .33, .66, 1)]
        s.tube(path, [.014, .011, .008, .005], sides=4, channel="stem" if s.season == "bare" else "leaf",
               palette=(.55, .8), cap=False)
        s.leaves_along(path, 4, .3, .6, "oval", start=.3, lift=.3, shrink=.25, segs=(3, 2), fold=.35, curl=.7,
                       spin=a)
        tip, tangent = path[-1], tangent_on(path, 1)
        for j in range(3):
            out = direction(a + j * 2.1 - 2.1, 1)
            keep, tone = s.keep(), s.leaf_tone()
            if keep:
                s.card(tip, (out + tangent).normalized(), UP, .24, .15, "oval", segs=(3, 2), fold=.4, curl=.6,
                       tone=tone)
        tips.append((path, a))
    for i, (path, a) in enumerate(tips):
        tip, tangent = path[-1], tangent_on(path, 1)
        if s.season == "bare":
            s.bud(tip, tangent, .02, .007, channel="stem", sides=3, tone=(.5, .75))
        elif s.season == "blossom" or s.bloom and (not s.fruit or i % 3 == 0):
            s.flower(tip + tangent * .06 + UP * .03, tangent + UP * .8, .075, petals=5, segs=(2, 2), heart=.24,
                     cup=.3)
        if s.fruit and i % 3:
            at = point_on(path, .62) + direction(a) * .05
            s.tube([at + UP * .06, at + UP * .02], [.004, .003], sides=3, channel="leaf", palette=(.5, .7),
                   cap=False)
            s.ball(at - UP * .015, .048, squash=1.35, sides=8, rings=5, dimple=.05, tone=(.72, 1))
            s.card(at + UP * .03, direction(a + 1, 1.4), UP, .03, .03, "blossom", segs=(1, 1), fold=0, curl=0,
                   tone=(.32, .5, .22), channel="detail", light=UP)
    if s.season == "autumn":
        for k in range(6):
            a = k * tau / 6 + .3
            s.card(direction(a) * .22 + UP * .004, direction(a + 1.2, -.05), UP, .08, .05, "oval", segs=(1, 2),
                   fold=.1, curl=0, tone=s.leaf_tone(), light=UP, bend=.2)


export_forms(build, "low_fruiting_bush", fruit=True, seasons=SEASONS)
