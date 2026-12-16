from math import pi

from mathutils import Vector

from kit import BRASS, CREAM, Piece, lit, rgb, spun

# The tin his saved seed is kept in, standing open on the bookshelf over the stairs corner, whose top is at SHELF: a
# painted sage tin with a rolled rim and a cream label, its lid hinged up against the wall behind, and inside it two
# files of seed envelopes stood on end, kraft, cream and pale green, each with a folded flap and a few lines of writing.
# Two more lie on the shelf beside it. The frame is the larder's: the middle of the tile at the origin, the wall at
# z = -.5.
tin = Piece(633_1)
SHELF = 2.075
WIDE, DEEP, TALL = .24, .14, .072
MIDDLE = -.36
WALL = .006
PAINT = rgb(0x7f9a7c)
INSIDE = rgb(0xb9b2a2)
INK = rgb(0x4a4038)
PAPERS = [rgb(0xc9a477), rgb(0xefe6d2), rgb(0xcfd8bf), rgb(0xd8b88a), rgb(0xe8dcc0)]

for x, z, size in ((0, MIDDLE - DEEP / 2 + WALL / 2, (WIDE, TALL, WALL)), (0, MIDDLE + DEEP / 2 - WALL / 2, (WIDE, TALL, WALL)),
                   (-WIDE / 2 + WALL / 2, MIDDLE, (WALL, TALL, DEEP)), (WIDE / 2 - WALL / 2, MIDDLE, (WALL, TALL, DEEP))):
    tin.box(size, (x, SHELF + TALL / 2, z), PAINT, bevel=.002, shade=(.82, 1.06), part="Gloss")
tin.box((WIDE - .01, .004, DEEP - .01), (0, SHELF + .004, MIDDLE), INSIDE)
rim = [(-WIDE / 2, -DEEP / 2), (WIDE / 2, -DEEP / 2), (WIDE / 2, DEEP / 2), (-WIDE / 2, DEEP / 2)]
tin.tube([Vector((x, SHELF + TALL, MIDDLE + z)) for x, z in rim + rim[:2]], [.004] * 6, lit(PAINT, 1.1), sides=5, part="Gloss",
         spread=0)
tin.box((WIDE - .002, .006, DEEP - .002), (0, SHELF + .003, MIDDLE), lit(PAINT, .7), part="Gloss")

front = MIDDLE + DEEP / 2 + .0015
tin.box((.13, .044, .002), (0, SHELF + .036, front), CREAM, bevel=.0008, spread=0)
tin.box((.12, .004, .0024), (0, SHELF + .05, front), lit(PAINT, .8), spread=0)
tin.box((.12, .004, .0024), (0, SHELF + .022, front), lit(PAINT, .8), spread=0)
for k, wide in enumerate((.07, .05)):
    tin.box((wide, .005, .0026), (0, SHELF + .04 - k * .01, front), INK, spread=0)

# The lid, hinged at the back of the rim and standing up against the wall, leaning back a little; its inside faces the
# room, plain tin with a pasted sowing chart.
hinge = Vector((0, SHELF + TALL, MIDDLE - DEEP / 2))
lean = spun(-pi / 2 - .16, "X")
lid = hinge + lean.to_3x3() @ Vector((0, .004, DEEP / 2 + .002))
tin.box((WIDE + .008, .008, DEEP + .004), lid, PAINT, lean, bevel=.002, part="Gloss")
inside = lean.to_3x3() @ Vector((0, -.0045, 0))
tin.box((WIDE - .01, .001, DEEP - .01), lid + inside, INSIDE, lean, spread=0, part="Gloss")
tin.box((.15, .0012, .1), lid + inside * 1.3, CREAM, lean, spread=0)
for row in range(5):
    tin.box((.12, .0014, .003), lid + inside * 1.45 + lean.to_3x3() @ Vector((0, 0, -.035 + row * .017)), lit(INK, 1.4), lean, spread=0)
for side in (-1, 1):
    tin.tube([hinge + Vector((side * .08, 0, 0)), hinge + Vector((side * .08 + side * .02, 0, 0))], [.004, .004], BRASS, sides=6,
             part="Gloss", flat=Vector((0, 1, 0)))


# A seed envelope `wide` by `tall` standing with its foot at `at`, its face to the room and leaning back by `tilt`: the
# paper, the flap folded down over its top, and lines of writing under the flap.
def envelope(at, wide, tall, paper, tilt=0., turn=0.):
    spin = spun(turn, "Y") @ spun(-tilt, "X")
    up = spin.to_3x3()
    at = Vector(at)
    tin.box((wide, tall, .003), at + up @ Vector((0, tall / 2, 0)), paper, spin, shade=(.8, 1.04), spread=.05)
    flap = [(-wide / 2, 0), (wide / 2, 0), (wide * .08, -tall * .28), (-wide * .08, -tall * .28)]
    tin.slab(flap, .001, at + up @ Vector((0, tall, .002)), lit(paper, .9), spin, spread=.03)
    for row in range(3):
        span = wide * tin.random.uniform(.45, .75)
        tin.box((span, .003, .0008), at + up @ Vector((-wide / 2 + .01 + span / 2, tall * (.58 - row * .12), .002)), lit(INK, 1.2 + .2 * row),
                spin, spread=0)


k = 0
for row, z in enumerate((-.42, -.395, -.37, -.345, -.32)):
    for column in (-.054, .054):
        if (row, column) in ((0, .054), (3, -.054)):
            continue
        envelope((column + tin.random.uniform(-.008, .008), SHELF + .006, z), .088, tin.random.uniform(.105, .125), PAPERS[k % len(PAPERS)],
                 tilt=.1 + .04 * row, turn=tin.random.uniform(-.06, .06))
        k += 1

for k, (x, z, turn) in enumerate(((.18, -.34, .3), (.19, -.31, -.2))):
    envelope((x, SHELF + .002 + k * .0035, z + .05), .07, .1, PAPERS[(k + 2) % len(PAPERS)], tilt=pi / 2, turn=turn)

tin.export()
