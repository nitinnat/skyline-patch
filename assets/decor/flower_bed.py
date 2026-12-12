from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

BROAD = species.BROAD

# A raised bed of planks between corner posts, capped, full of dark soil and planted with nine clumps of flowers.
CEDAR = rgb(0x9a6a40)
CAP = rgb(0xb07c4f)
SOIL = rgb(0x4a3426)
LEAF = (rgb(0x3e6d2f), rgb(0x79a84c))
STEM = rgb(0x4f7f38)
PETALS = [(rgb(a), rgb(b)) for a, b in ((0xe86f90, 0xffa6be), (0xf2b33d, 0xffd978), (0xe9e4dc, 0xffffff), (0x8f78c4, 0xc0aee6),
                                         (0xe0553f, 0xff8a6e))]
HEART = (rgb(0x8a5a1c), rgb(0xf0c040))
HALF, TALL = .43, .23

bed = Piece(303)
pick = bed.random

for x in (-1, 1):
    for z in (-1, 1):
        bed.board((.075, TALL + .03, .075), (x * (HALF - .0375), (TALL + .03) / 2, z * (HALF - .0375)), lit(CEDAR, .85), bevel=.01,
                  skip=("-y",), wobble=.01)
for turn in range(4):
    spin = Matrix.Rotation(turn * pi / 2, 4, "Y")
    for k in range(2):
        y = .012 + k * .108 + .054
        bed.board((2 * HALF - .15, .1, .03), spin @ Vector((0, y, HALF - .02)), CEDAR, spin, bevel=.008, wobble=.012)
        for x in (-HALF + .1, HALF - .1):
            bed.nail(spin @ Vector((x, y + .02, HALF - .004)), spin @ Vector((0, 0, 1)), .008, IRON)
    bed.board((2 * HALF + .02, .028, .085), spin @ Vector((0, TALL + .014 + .003 * (turn % 2), HALF - .03)), CAP, spin, bevel=.008, wobble=.006,
              shade=(.85, 1.1))

# The soil, heaped a little in the middle and crumbly in tone.
rows = 6
soil = [Vector((-HALF + .06 + i * (2 * HALF - .12) / rows, TALL - .025 + .025 * (1 - ((i - rows / 2) / 3) ** 2) * (1 - ((j - rows / 2) / 3) ** 2),
                -HALF + .06 + j * (2 * HALF - .12) / rows)) for j in range(rows + 1) for i in range(rows + 1)]
faces = [(j * (rows + 1) + i, (j + 1) * (rows + 1) + i, (j + 1) * (rows + 1) + i + 1, j * (rows + 1) + i + 1)
         for j in range(rows) for i in range(rows)]
bed.surface(soil, faces, [lit(SOIL, pick.uniform(.8, 1.15)) for _ in soil], smooth=True)

for k in range(9):
    cx = ((k % 3) - 1) * .24 + pick.uniform(-.03, .03)
    cz = (k // 3 - 1) * .24 + pick.uniform(-.03, .03)
    base = Vector((cx, TALL, cz))
    spin = pick.uniform(0, tau)
    for i in range(7):
        a = spin + tau * i / 7
        bed.leaf(base + Vector((0, .01, 0)), Vector((cos(a), pick.uniform(.3, .8), sin(a))), pick.uniform(.11, .15), *LEAF,
                 outline=BROAD, spokes=6, rings=2, width=.8, fold=.2, droop=.25)
    petal = PETALS[k % len(PETALS)]
    for i in range(3):
        a = spin + tau * (i + .3) / 3
        head = base + Vector((cos(a) * .045, pick.uniform(.17, .25), sin(a) * .045))
        bed.tube([base, base + (head - base) * .5 + Vector((pick.uniform(-.01, .01), 0, 0)), head], [.006, .005, .004], STEM, sides=4)
        bed.flower(head, Vector((cos(a) * .4, 1, .35 + sin(a) * .3)), pick.uniform(.06, .075), petal, HEART, petals=5 + (k % 3 == 0))

bed.export()
