from math import cos, pi, sin, tau

from mathutils import Vector

from kit import Piece, lit, rgb, species

# A timber trellis arch to walk through: two lattice sides, each a pair of posts with a centre rod and rungs between
# them, and a top of three curved bands joined by slats. A climbing rose roots at the foot of each side, twines up its
# posts and over the top, in leaf and in flower, swaying in the wind.
WOOD = rgb(0x7f6c58)
STEM = rgb(0x55542f)
LEAVES = (rgb(0x2c5426), rgb(0x5a8a40))
ROSES = [(rgb(0xd88aa0), rgb(0xf6d2dc)), (rgb(0xb8506a), rgb(0xe88aa0))]
HEART = (rgb(0xb88a2a), rgb(0xe8c860))
ARCH, HALF = 1.75, .42

arch = Piece(338)
pick = arch.random

for side in (-1, 1):
    x = side * HALF
    for z in (-.16, .16):
        arch.board((.06, ARCH + .01, .06), (x, (ARCH + .01) / 2, z), WOOD, bevel=.012, wobble=.004)
        arch.board((.08, .03, .08), (x, .015, z), lit(WOOD, .8), bevel=.008, wobble=0)
    arch.board((.024, ARCH - .1, .024), (x, (ARCH - .1) / 2 + .04, 0), WOOD, bevel=.006, wobble=.004)
    for k in range(6):
        arch.board((.034, .03, .36), (x, .24 + k * .28, 0), lit(WOOD, pick.uniform(.94, 1.06)), bevel=.007, wobble=.006)

# The top: an outer band over each pair of posts and a lighter one between them, with slats across.
for radius, z, size in ((HALF, -.16, .05), (HALF, .16, .05), (HALF - .08, 0, .03)):
    curve = [Vector((radius * cos(a), ARCH + radius * sin(a), z)) for a in (pi * k / 16 for k in range(17))]
    arch.tube(curve, [size / 2] * 17, WOOD, sides=6, flat=Vector((0, 0, 1)))
for k in range(1, 8):
    a = pi * k / 8
    out = Vector((cos(a), sin(a), 0))
    arch.beam(Vector((0, ARCH, -.19)) + out * HALF, Vector((0, ARCH, .19)) + out * HALF, (.03, .03), lit(WOOD, 1.05), bevel=.007, wobble=.006)


def along(path, t):
    i = min(int(t * (len(path) - 1)), len(path) - 2)
    return path[i].lerp(path[i + 1], t * (len(path) - 1) - i)


# A rose on each side, from its foot up the lattice and over the top.
for side in (-1, 1):
    rise = [Vector((side * (HALF + .04 * sin(k * 1.7)), .04 + k * .195, .15 * sin(k * 1.3 + side))) for k in range(10)]
    over = [Vector((cos(a) * (HALF + .02), ARCH + sin(a) * (HALF + .02), .1 * sin(k * 2.1 + side)))
            for k, a in enumerate((pi if side < 0 else 0) + side * (k + 1) * .27 for k in range(6))]
    path = rise + over
    arch.tube(path, [.012 - .007 * k / len(path) for k in range(len(path))], STEM, sides=4, part="Sway")
    for k in range(140):
        t = (k + pick.uniform(0, .7)) / 140
        at = along(path, t) + Vector((pick.uniform(-.04, .04), 0, pick.uniform(-.07, .07)))
        a = pick.uniform(0, tau)
        arch.leaf(at, Vector((cos(a), pick.uniform(.2, .9), sin(a) + .5)), pick.uniform(.15, .21), *LEAVES, part="Sway", outline=species.CHERRY,
                  spokes=4, rings=1, width=1.8, droop=.08)
    for k in range(9):
        at = along(path, (k + .5) / 9) + Vector((0, 0, pick.uniform(-.06, .06)))
        facing = Vector((side * .4, .8, .7 if k % 2 else -.3))
        arch.flower(at, facing, .085, ROSES[k % 2], HEART, part="Sway", petals=6, cup=.45, outline=species.ROUND_PETAL, width=.9, ruffle=.1,
                    detail=1)

arch.export()
