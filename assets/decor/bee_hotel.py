from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A bee hotel on a timber post, facing the morning: a deep frame under a little pitched roof, packed with bundles of
# paper-lined tubes and hollow reeds of the width mason bees choose, a drilled block among them. Some tube ends are
# sealed with mud where a bee has laid her cells. Flat stones and clover sit round the foot of the post.
TIMBER = rgb(0x8a6646)
FRAME = rgb(0x9c7650)
ROOF = [rgb(c) for c in (0x6f5a48, 0x7c6552, 0x64503f, 0x735e4b)]
REED = [rgb(c) for c in (0xd8c08a, 0xc9ac74, 0xe0cc98)]
PAPER = rgb(0xb99a6a)
BLOCK = rgb(0xb58a5c)
HOLE = rgb(0x22170f)
MUD = [rgb(c) for c in (0x7a6048, 0x6c5440, 0x857058)]
STONES = [rgb(c) for c in (0xa59d90, 0x978f82, 0xb3ab9e)]
CLOVER = (rgb(0x3f6b35), rgb(0x76a24e))
BLOOM = (rgb(0xe8d8e8), rgb(0xffffff))
HEART = (rgb(0xd0b0c8), rgb(0xf0e0ea))
FLOOR, TALL, HALF, DEEP = .82, .42, .2, .14
CELL = .02

hotel = Piece(337)
pick = hotel.random

for k in range(5):
    a = tau * k / 5 + .7
    hotel.slab([(-.06, -.045), (.055, -.05), (.07, .035), (-.045, .055)], .022, (cos(a) * .12, .011, sin(a) * .1), pick.choice(STONES),
               Matrix.Rotation(pi / 2, 4, "X") @ Matrix.Rotation(a, 4, "Z"), bevel=.006, shade=(.75, 1.05))
hotel.board((.08, FLOOR, .08), (0, FLOOR / 2, -.03), TIMBER, bevel=.012, skip=("-y",), wobble=.005, shade=(.75, 1.05))
for side in (-1, 1):
    hotel.beam((side * .03, FLOOR - .17, -.03), (side * .15, FLOOR - .01, -.03), (.03, .025), lit(TIMBER, .9), wobble=.004)

# The frame: a back, two sides, a floor and a shelf across the middle.
hotel.board((2 * HALF + .04, TALL, .02), (0, FLOOR + TALL / 2, -DEEP), lit(FRAME, .8), bevel=.005, wobble=.004)
for side in (-1, 1):
    hotel.board((.03, TALL, 2 * DEEP + .02), (side * (HALF + .005), FLOOR + TALL / 2, 0), lit(FRAME, 1 - .05 * side), bevel=.006, wobble=.004)
for y in (FLOOR + .015, FLOOR + TALL / 2):
    hotel.board((2 * HALF, .03, 2 * DEEP + .02), (0, y, 0), lit(FRAME, 1.05), bevel=.006, wobble=.004)


# A tube end at `at` on the face: a ring of reed or paper round a dark hole, or a mud seal where a bee has nested.
def tube_end(at, radius, color, sealed):
    at = Vector(at)
    rim = [at + Vector((radius * cos(tau * i / 7), radius * sin(tau * i / 7), 0)) for i in range(7)]
    inner = [at + Vector((radius * .62 * cos(tau * i / 7), radius * .62 * sin(tau * i / 7), -.002)) for i in range(7)]
    face = pick.choice(MUD) if sealed else HOLE
    hotel.surface(rim + inner, [(i, (i + 1) % 7, 7 + (i + 1) % 7, 7 + i) for i in range(7)], [lit(color, pick.uniform(.9, 1.1))] * 7 + [lit(color, .75)] * 7,
                  weather=False)
    hotel.face(inner, [lit(face, .8 + .25 * (i < 3)) for i in range(7)], weather=False)


# A bundle of tubes in a bay of the frame, packed in rows with their ends a little ragged.
def bundle(left, right, bottom, top, colors, sealed):
    y = bottom + CELL
    row = 0
    while y < top - CELL * .8:
        x = left + CELL * (1.1 + .5 * (row % 2))
        while x < right - CELL * .9:
            radius = CELL * pick.uniform(.82, .98)
            front = DEEP + .006 - pick.uniform(0, .012)
            tube_end((x, y, front), radius, pick.choice(colors), pick.random() < sealed)
            x += CELL * 2.05
        y += CELL * 1.78
        row += 1


bundle(-HALF + .01, .02, FLOOR + .03, FLOOR + TALL / 2 - .015, REED, .3)
bundle(-HALF + .01, .02, FLOOR + TALL / 2 + .015, FLOOR + TALL - .01, REED, .4)
bundle(.02, HALF - .01, FLOOR + TALL / 2 + .015, FLOOR + TALL - .01, [PAPER, lit(PAPER, 1.1)], .45)
hotel.board((.02, TALL - .03, 2 * DEEP), (.02, FLOOR + TALL / 2 + .008, 0), lit(FRAME, .9), bevel=.004, wobble=.003)

# The drilled block: a sawn timber in the lower right bay with rows of holes bored into its face.
hotel.board((HALF - .03, TALL / 2 - .04, 2 * DEEP - .02), ((HALF + .02) / 2 + .005, FLOOR + TALL / 4 + .01, -.005), BLOCK, bevel=.006, wobble=.004)
for row in range(3):
    for col in range(4):
        at = (.05 + col * .042 + (row % 2) * .018, FLOOR + .06 + row * .05, DEEP - .011)
        if at[0] < HALF - .02:
            tube_end(at, CELL * .75, lit(BLOCK, 1.1), pick.random() < .35)

# The roof: two shingled boards pitched from a ridge running back, overhanging the front to keep rain off the tubes.
ridge = Vector((0, FLOOR + TALL + .13, -DEEP - .04))
for side in (1, -1):
    down = Vector((side * cos(.58), -sin(.58), 0))
    hotel.shingles(ridge, (0, 0, 1), down, 2 * DEEP + .14, HALF / cos(.58) + .06, ROOF, .09, .06, .008, butts=True)
for z in (-DEEP, DEEP + .004):
    hotel.slab([(-HALF - .02, 0), (HALF + .02, 0), (0, .13)], .018, (0, FLOOR + TALL - .005, z), lit(FRAME, .9), shade=(.8, 1.02))
hotel.board((.024, .03, 2 * DEEP + .16), ridge + Vector((0, .02, DEEP + .07)), lit(TIMBER, .8), bevel=.008, wobble=.003)
for x in (-.12, .12):
    hotel.nail((x, FLOOR + TALL - .03, DEEP + .012), (0, 0, 1), .005, IRON)

# Clover through the stones, its white heads stirring.
for k in range(6):
    a = tau * k / 6 + .2
    base = Vector((cos(a) * .15, .02, sin(a) * .13 + .02))
    for i in range(3):
        turn = a + tau * i / 3
        hotel.leaf(base, Vector((cos(turn), 1.2, sin(turn))), .035, *CLOVER, part="Sway", outline=species.PEPPER, spokes=3, rings=1, width=.7,
                   fold=.05, droop=.05)
    if k % 2:
        head = base + Vector((0, pick.uniform(.07, .09), 0))
        hotel.tube([base, head], [.003, .003], CLOVER[0], sides=3, part="Sway")
        hotel.flower(head, Vector((0, 1, .3)), .022, BLOOM, HEART, part="Sway", petals=8, cup=.9, detail=1)

hotel.export()
