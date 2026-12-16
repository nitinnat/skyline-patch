from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# A cast-stone bird bath: a stepped square foot, a turned baluster stem with a collar at its waist, and a shallow
# scalloped basin with a rolled lip, its water the game's own so it ripples in the rain. Lichen and moss gather where
# the stone stays damp, at the foot and in the shade under the lip.
STONE = rgb(0xa39a88)
PALE = rgb(0xb7ae9c)
MOSS = rgb(0x5a6a3c)
LICHEN = rgb(0x9aa070)
RIM, LIP, WATER = .384, .776, .747

bath = Piece(331)
pick = bath.random


def stone(color, y):
    return mix(lit(color, .82), color, min(1, y / .3))


bath.board((.5, .05, .5), (0, .025, 0), STONE, bevel=.012, wobble=.004, shade=(.78, 1))
bath.board((.38, .05, .38), (0, .075, 0), PALE, bevel=.012, wobble=.004, shade=(.85, 1.04))
stem = [(.13, .1), (.13, .12), (.1, .14), (.085, .2), (.07, .28), (.068, .33), (.088, .36), (.088, .385), (.07, .41), (.076, .48),
        (.094, .53), (.08, .58), (.11, .6), (.11, .62)]
bath.lathe([(r, y, stone(STONE, y)) for r, y in stem], (0, 0, 0), sides=16)
scallop = 12
basin = [(.12, .6), (.25, .64), (.33, .69), (.37, .735), (RIM, .76), (RIM + .004, LIP), (.37, .789), (.345, .786), (.33, .765)]
for k, (r, y) in enumerate(basin):
    ring = []
    for i in range(32):
        a = tau * i / 32
        wave = 1 + (.018 * cos(scallop * a) if k >= 4 else 0)
        ring.append(Vector((r * wave * cos(a), y, r * wave * sin(a))))
    basin[k] = ring
vertices = [p for ring in basin for p in ring]
faces = [(k * 32 + i, k * 32 + (i + 1) % 32, (k - 1) * 32 + (i + 1) % 32, (k - 1) * 32 + i) for k in range(1, len(basin)) for i in range(32)]
faces.append(tuple(range(31, -1, -1)))
colors = [lit(stone(PALE if p.y > .7 else STONE, p.y), .9 + .14 * sin(2.5 * p.x + .6)) for p in vertices]
bath.surface(vertices, faces, colors, smooth=True)
bath.lathe([(.33, .765, lit(STONE, .7)), (.31, .742, lit(STONE, .6)), (.15, .725, lit(STONE, .55)), (.001, .72, lit(STONE, .5))], (0, 0, 0), sides=24)
bath.lathe([(.316, 0, (1, 1, 1)), (.001, 0, (1, 1, 1))], (0, WATER, 0), sides=24, part="Water", weather=False)

# Moss in the corners of the foot and under the lip, lichen freckling the basin's outside.
for x, z, size in ((.22, -.2, .05), (-.21, .2, .04), (.18, .19, .03)):
    bath.blob((x, .052, z), (size * 1.3, size * .35, size), MOSS, sides=6, rings=2, lumps=.25)
for k in range(9):
    a = tau * k / 9 + pick.uniform(-.2, .2)
    r = pick.uniform(.27, .35)
    y = .64 + (r - .25) * .9
    out = Vector((cos(a), .6, sin(a))).normalized()
    bath.blob(Vector((cos(a) * r, y, sin(a) * r)) + out * .004, (.022, .006, .018), lit(LICHEN, pick.uniform(.85, 1.1)), sides=5, rings=1, lumps=.3)

bath.export()
