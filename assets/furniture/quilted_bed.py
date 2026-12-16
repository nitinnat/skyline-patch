from math import pi

from mathutils import Vector

from kit import CREAM, DUSK, FLOOR, MUSTARD, OAK, OATMEAL, Piece, RUST, SAGE, lit, rgb, spun

# A double bed in oak two tiles square, its head against the wall: turned posts with ball finials, a headboard of three
# fielded panels under a shaped top rail, a lower footboard, and deep side rails. On it a cream mattress, two plump
# pillows, a patchwork quilt of puffed squares in rust, sage, mustard, dusk and oatmeal falling over both sides, and a
# sage blanket folded across its foot.
bed = Piece(650_9)
W, L = 1.7, 1.8
HEAD, FOOT = -L / 2, L / 2
RAIL = .3
MATTRESS = .52
PATCHES = [RUST, CREAM, SAGE, MUSTARD, DUSK, OATMEAL]


def post(x, z, tall):
    bed.box((.08, tall - FLOOR, .08), (x, (tall + FLOOR) / 2, z), OAK, bevel=.014, shade=(.86, 1.04))
    for y in (.16, tall - .08):
        bed.box((.095, .03, .095), (x, y, z), lit(OAK, 1.06), bevel=.008)
    bed.lathe([(.02, 0, OAK), (.03, .02, lit(OAK, 1.08)), (.05, .06, OAK), (.044, .1, lit(OAK, 1.12)), (.02, .12, OAK), (.002, .125, OAK)],
              (x, tall, z), sides=14)


for x in (-W / 2, W / 2):
    post(x, HEAD, 1.24)
    post(x, FOOT, .7)
    bed.box((.045, .16, L - .08), (x, RAIL, 0), lit(OAK, .96), bevel=.01, shade=(.88, 1.04))

bed.box((W - .08, .5, .05), (0, .86, HEAD), lit(OAK, .9), bevel=.01)
for k in range(3):
    x0 = -W / 2 + .1 + k * (W - .2) / 3
    bed.front(x0 + .02, .66, x0 + (W - .2) / 3 - .02, 1.06, HEAD + .025, OAK, rail=.05)
crest = [(-W / 2 + .04, 0), (W / 2 - .04, 0), (W / 2 - .04, .06), (.3, .09), (0, .12), (-.3, .09), (-W / 2 + .04, .06)]
bed.slab(crest, .06, (0, 1.11, HEAD), lit(OAK, 1.04), bevel=.01)
bed.box((W - .08, .14, .06), (0, .42, HEAD), lit(OAK, .94), bevel=.01)
bed.box((W - .08, .3, .05), (0, .44, FOOT), lit(OAK, .9), bevel=.01, shade=(.88, 1.04))
bed.front(-W / 2 + .12, .34, W / 2 - .12, .56, FOOT + .025, OAK, rail=.05)
bed.box((W - .04, .04, .07), (0, .61, FOOT), lit(OAK, 1.06), bevel=.012)

bed.box((W - .08, .03, L - .1), (0, RAIL + .06, 0), lit(OAK, .7), bevel=.006)
mattress = (W - .1, .2, L - .12)
bed.cushion(mattress, (0, MATTRESS - .1, 0), CREAM, round=.05, puff=.01)
bed.seam(mattress, (0, 0, 0), MATTRESS - .004, lit(CREAM, .9), inset=.004)

for x in (-.38, .38):
    bed.cushion((.62, .16, .36), (x, MATTRESS + .1, HEAD + .26), rgb(0xf4eee2), spun(-.25, "X"), round=.07, puff=.045)

# The quilt: puffed squares over the mattress top from below the pillows to its foot, and down each side as far as the
# side rail.
SQ = (W - .1) / 6
top = MATTRESS + .018
cols, rows = 6, 5
z0 = FOOT - .07 - rows * SQ
for i in range(cols):
    for j in range(rows):
        x = -SQ * cols / 2 + (i + .5) * SQ
        z = z0 + (j + .5) * SQ
        bed.cushion((SQ - .006, .03, SQ - .006), (x, top, z), PATCHES[(i * 2 + j * 3) % len(PATCHES)], round=.012, puff=.012)
for side in (-1, 1):
    x = side * (SQ * cols / 2 + .016)
    for j in range(rows):
        z = z0 + (j + .5) * SQ
        bed.cushion((.2, .03, SQ - .006), (x, top - .1, z), PATCHES[(j * 3 + (4 if side > 0 else 1)) % len(PATCHES)],
                    spun(side * pi / 2, "Z"), round=.012, puff=.01)
    bed.box((.012, .03, rows * SQ), (x * 1.005, top - .2, z0 + rows * SQ / 2), lit(CREAM, .95), bevel=.004, spread=0)

for k in range(3):
    bed.cushion((W - .3, .026, .3), Vector((0, top + .03 + k * .024, FOOT - .32)), lit(SAGE, .95 + .04 * k), round=.012, puff=.004)
for x in (-.55, -.45, .45, .55):
    bed.box((.03, .003, .26), (x, top + .0905, FOOT - .32), lit(CREAM, .95), spread=0, skip=("-y",))

bed.export()
