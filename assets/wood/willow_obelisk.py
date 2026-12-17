from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, rgb
from sticks import lash, stick

# A woven obelisk of gale wood for a climber to scramble up, set corner-on: four stout uprights pushed into the ground
# at the corners of a square and drawn together at the top, where twine ties them under a knob of wound withies, three
# bands of thin withies woven in and out round them, and crossed braces on every face between the bands.
TOP, BASE = 1.42, .3
WITHY = (rgb(0x8c6a44), rgb(0x7a5c3c), rgb(0x9a7a52), rgb(0x86643e), rgb(0x94744a))
BANDS = (.24, .62, .98)

obelisk = Piece(71702)
pick = obelisk.random


def corner(k, y):
    a = tau * k / 4 + tau / 4
    reach = BASE * (1 - y / TOP) ** .9 + .02
    return Vector((reach * cos(a), y, reach * sin(a)))


for k in range(4):
    stick(obelisk, corner(k, 0) + Vector((0, -.02, 0)), corner(k, TOP - .04), .032, bend=.012, twigs=0)
lash(obelisk, (0, TOP - .1, 0), (0, 1, 0), .035, turns=4)
for y in BANDS:
    for strand in range(4):
        height = y + strand * .026
        points = []
        for k in range(13):
            side, t = divmod(k, 3)
            a, b = corner(side % 4, height), corner((side + 1) % 4, height)
            p = a.lerp(b, t / 3)
            points.append(p + Vector((p.x, 0, p.z)).normalized() * (.007 if (k + strand) % 2 else -.004))
        obelisk.tube(points, [.009] * len(points), WITHY[strand], sides=4)
for low, high in zip(BANDS, BANDS[1:]):
    for k in range(4):
        for a, b in ((k, k + 1), (k + 1, k)):
            stick(obelisk, corner(a % 4, low + .1), corner(b % 4, high - .01), .01, bend=.006, twigs=0, snapped=False, sides=4)
obelisk.lathe([(.024, TOP - .05, lit(WITHY[1], .9)), (.044, TOP, WITHY[0]), (.036, TOP + .045, lit(WITHY[0], 1.08)),
               (.004, TOP + .075, lit(WITHY[2], 1.1))], (0, 0, 0), sides=8)

obelisk.export()
