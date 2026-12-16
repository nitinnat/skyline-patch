from math import cos, pi, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# The Settled In landmark: a dressed sandstone milestone with a rounded head, a sunk panel carved with a sprouting
# seedling and a line of cut marks below it, bedded in a ring of cobbles with moss, clover and a few daisies about it.
SAND = rgb(0xc8b08a)
CUT = rgb(0x7d6a4f)
COBBLES = [rgb(c) for c in (0x9d968a, 0xaca596, 0x8d877c, 0xb6ae9e)]
MOSS = rgb(0x6f8446)
CLOVER = (rgb(0x3f6b35), rgb(0x76a050))
DAISY = (rgb(0xf4f0e6), rgb(0xffffff))
HEART = (rgb(0xd89a1a), rgb(0xf4c64f))
WIDE, TALL, DEEP = .36, .86, .16

stone = Piece(57506)
pick = stone.random


def head(half, rise, segments=9):
    return [(-half, 0), (half, 0)] + [(half * cos(pi * i / segments), TALL - half + rise * sin(pi * i / segments))
                                      for i in range(segments + 1)]


for k in range(12):
    a = tau * k / 12 + pick.uniform(-.1, .1)
    r = pick.uniform(.3, .34)
    stone.blob((r * cos(a), .015, r * sin(a) * .8), (pick.uniform(.06, .075), .025, pick.uniform(.05, .065)),
               mix(pick.choice(COBBLES), MOSS, pick.uniform(0, .3)), sides=6, rings=3, lumps=.1)
stone.box((WIDE + .12, .06, DEEP + .12), (0, .03, 0), lit(SAND, .82), bevel=.015, shade=(.7, 1))
stone.slab(head(WIDE / 2, WIDE / 2), DEEP, (0, .06, 0), SAND, bevel=.02, shade=(.72, 1.05), spread=.03)

# The carving: a sunk panel, darker for its shadow, and in it a seedling's stem with two seed leaves and a true leaf,
# cut as shallow grooves, then three cut marks under the panel.
front = DEEP / 2 + .002
panel = [(-.11, .52), (.11, .52)] + [(.11 * cos(pi * i / 7), .76 + .08 * sin(pi * i / 7)) for i in range(8)]
stone.face([Vector((x, y, front)) for x, y in panel], [lit(CUT, 1.2 + .15 * (y - .52) / .32) for _, y in panel])
groove = .004 + front


def cut(points, width):
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        d = Vector((x1 - x0, y1 - y0, 0)).normalized()
        n = Vector((-d.y, d.x, 0)) * width
        a, b = Vector((x0, y0, groove)), Vector((x1, y1, groove))
        stone.face([a - n, b - n, b + n, a + n], [lit(CUT, .7)] * 4, weather=False)


ground = .56
cut([(0, ground), (0, ground + .05), (.004, ground + .1), (0, ground + .14)], .006)
for side in (1, -1):
    leaf = [(0, ground + .07)] + [(side * .045 * sin(pi * t / 6), ground + .07 + .045 * t / 6 + .018 * sin(pi * t / 6)) for t in range(1, 7)]
    cut(leaf, .005)
cut([(0, ground + .14), (.02, ground + .165), (.012, ground + .19), (-.006, ground + .17), (0, ground + .14)], .005)
cut([(-.08, ground), (.08, ground)], .004)
for k, x in enumerate((-.05, 0, .05)):
    cut([(x, .34 + .012 * (k % 2)), (x, .44 + .012 * (k % 2))], .007)
stone.box((.2, .008, .006), (0, .3, groove - .003), lit(CUT, .8), spread=0)

# Clover and daisies about the foot.
for k in range(9):
    a = tau * k / 9 + .3
    at = Vector((.27 * cos(a), .01, .22 * sin(a) + .03))
    for i in range(3):
        b = tau * i / 3 + a
        stone.leaf(at + Vector((0, .02, 0)), Vector((cos(b), .3, sin(b))), .022, *CLOVER, spokes=4, rings=1, width=.9, droop=.05)
    if k % 3 == 0:
        bloom = at + Vector((pick.uniform(-.02, .02), .07, .02))
        stone.tube([at, bloom], [.003, .0025], CLOVER[0], sides=3)
        stone.flower(bloom, Vector((0, 1, .5)), .022, DAISY, HEART, petals=10, cup=.1, detail=1)

stone.export()
