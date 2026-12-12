from math import cos, pi, sin, tan, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A birdhouse on a timber post: a little house of cream boards with its gable to the front, a round door ringed in
# trim with a perch peg under it, and a slate-blue shingled roof whose barge boards stand upright, so it keeps its pitch
# under snow. Flat stones sit round the foot of the post and crocuses come up through them, stirring in the wind.
POST = rgb(0x8a6646)
CREAM = rgb(0xf0e2c4)
TRIM = rgb(0x6f9fb3)
HOLE = rgb(0x24180f)
SLATE = [rgb(c) for c in (0x5f7f8f, 0x6b8c9a, 0x557482, 0x66889a)]
STONES = [rgb(c) for c in (0xa59d90, 0x978f82, 0xb3ab9e)]
LEAF = (rgb(0x3f6b35), rgb(0x6f9a48))
STEM = rgb(0x5b8a45)
CROCUS = [(rgb(a), rgb(b)) for a, b in ((0x7f5ac8, 0xb79af0), (0xe8e0f0, 0xffffff), (0xa77ae8, 0xd6c0f8), (0xe8b830, 0xf8dc70))]
HEART = (rgb(0xc87a14), rgb(0xf4c64f))
FLOOR, WALL, HALF, DEEP = 1.17, .23, .11, .1
PITCH, RUN = .72, .165

house = Piece(315)
pick = house.random

for k in range(4):
    a = tau * k / 4 + .5
    at = (cos(a) * .1, .012, sin(a) * .1)
    house.slab([(-.07, -.05), (.06, -.055), (.075, .04), (-.05, .06)], .024, at, pick.choice(STONES),
               Matrix.Rotation(pi / 2, 4, "X") @ Matrix.Rotation(a, 4, "Z"),
               bevel=.006, shade=(.75, 1.05))
house.board((.075, FLOOR, .075), (0, FLOOR / 2, 0), POST, bevel=.012, skip=("-y",), wobble=.005, shade=(.75, 1.05))
for side in (1, -1):
    house.beam((side * .03, FLOOR - .16, 0), (side * .13, FLOOR - .01, 0), (.03, .025), lit(POST, .9), wobble=.004)
house.board((.27, .025, .25), (0, FLOOR + .012, 0), lit(POST, 1.05), bevel=.006, wobble=.004)

# The walls: a cream box with three boards across its face and the gable above them.
house.box((2 * HALF, WALL, 2 * DEEP), (0, FLOOR + .025 + WALL / 2, 0), CREAM, bevel=.006, shade=(.88, 1.05))
for k in range(3):
    house.board((2 * HALF / 3 - .006, WALL - .01, .012), ((k - 1) * 2 * HALF / 3, FLOOR + .025 + WALL / 2, DEEP + .004), lit(CREAM, pick.uniform(.96, 1.04)),
                bevel=.003, wobble=.006, shade=(.85, 1.05))
top = FLOOR + .025 + WALL
for z, face in ((DEEP + .006, 1), (-DEEP, -1)):
    house.slab([(-HALF, 0), (HALF, 0), (0, HALF * tan(PITCH))], .012, (0, top, z), lit(CREAM, 1.02), shade=(.9, 1.06))

# The door: a dark round hole in a ring of trim, a peg to perch on below it, and a couple of nails.
door = Vector((0, FLOOR + .025 + WALL * .58, DEEP + .012))
house.face([door + Vector((.034 * cos(tau * i / 12), .034 * sin(tau * i / 12), .002)) for i in range(12)], [lit(HOLE, .8 + .3 * (i < 6)) for i in range(12)],
           weather=False)
rim = [(.034, 0, lit(TRIM, .8)), (.046, .006, TRIM), (.046, .012, lit(TRIM, 1.15)), (.036, .014, lit(TRIM, 1.05))]
ring = []
for k, (r, out, color) in enumerate(rim):
    for i in range(12):
        a = tau * i / 12
        ring.append(door + Vector((r * cos(a), r * sin(a), out)))
faces = [(k * 12 + i, k * 12 + (i + 1) % 12, (k + 1) * 12 + (i + 1) % 12, (k + 1) * 12 + i) for k in range(len(rim) - 1) for i in range(12)]
house.surface(ring, faces, [color for _, _, color in rim for _ in range(12)], smooth=True)
house.tube([door + Vector((0, -.065, -.005)), door + Vector((0, -.066, .05))], [.007, .006], lit(POST, .8), sides=5, flat=Vector((0, 1, 0)))
for x in (-.08, .08):
    house.nail((x, top - .02, DEEP + .012), (0, 0, 1), .005, IRON)

# The roof: a ridge running back from the gable and two shingled slopes falling to the sides, barge boards along the
# front rakes and a ridge board on top.
ridge = Vector((0, top + RUN * tan(PITCH) + .008, -DEEP - .05))
length = 2 * DEEP + .1
for side in (1, -1):
    down = Vector((side * cos(PITCH), -sin(PITCH), 0))
    house.shingles(ridge, (0, 0, 1), down, length, RUN / cos(PITCH) + .02, SLATE, .07, .05, .006, butts=True)
    for z in (ridge.z - .004, ridge.z + length + .004):
        house.beam((0, ridge.y + .008, z), (side * (RUN + .015), ridge.y + .008 - (RUN + .015) * tan(PITCH), z), (.022, .03), lit(CREAM, .97), wobble=.004)
house.board((.024, .03, length + .03), ridge + Vector((0, .02, length / 2)), lit(TRIM, .8), bevel=.008, wobble=.003)

# Crocuses through the stones: a few strappy leaves and a cupped flower on a short stem.
for k in range(5):
    a = tau * k / 5 + .9
    base = Vector((cos(a) * .15, .02, sin(a) * .13 + .03))
    for i in (-1, 1):
        house.leaf(base, Vector((cos(a) * .3 + i * .3, 1, sin(a) * .3)), pick.uniform(.07, .09), *LEAF, part="Sway", outline=species.PEPPER,
                   spokes=4, rings=1, width=.35, fold=.15, droop=.12)
    head = base + Vector((pick.uniform(-.01, .01), pick.uniform(.075, .1), pick.uniform(-.01, .01)))
    house.tube([base, head], [.004, .004], STEM, sides=4, part="Sway")
    house.flower(head, Vector((cos(a) * .25, 1, sin(a) * .25 + .2)), .036, CROCUS[k % len(CROCUS)], HEART, part="Sway", petals=6, cup=.75,
                 detail=1)

house.export()
