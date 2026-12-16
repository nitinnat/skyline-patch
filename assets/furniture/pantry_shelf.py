from math import pi, sin

from kit import BRASS, FLOOR, LINEN, OAK, PINE, Piece, SAGE, WALNUT, lit, rgb

# Pantry shelving two tiles long against the wall: four open pine shelves between oak uprights on a plinth, a back of
# sage beadboard, a scalloped linen edging pinned along each shelf's front, brass cup hooks under each shelf for
# drying bunches, and a moulded cornice. The shelves stand empty; the game sets the larder's jars on them, six to a
# shelf, the slots `frontend/src/kitchen/shelving.ts` lists.
shelf = Piece(581_1)
BACK = -.48
W, DEEP = 1.84, .4
FRONT = BACK + DEEP
SHELVES = (.3, .74, 1.18, 1.62)
TOP = 2.02
SLOTS = [-.75 + .3 * k for k in range(6)]

shelf.box((W - .06, SHELVES[0] - FLOOR - .02, DEEP - .03), (0, (FLOOR + SHELVES[0] - .02) / 2, BACK + DEEP / 2 - .015), lit(OAK, .8), bevel=.01,
          shade=(.85, 1))
for side in (-1, 1):
    shelf.box((.05, TOP - FLOOR, DEEP), (side * (W / 2 - .025), (TOP + FLOOR) / 2, BACK + DEEP / 2), OAK, bevel=.01, shade=(.88, 1.04))
    shelf.box((.06, .08, DEEP + .01), (side * (W / 2 - .03), FLOOR + .04, BACK + DEEP / 2 + .005), lit(OAK, .72), bevel=.008)
BOARDS = 14
for k in range(BOARDS):
    wide = (W - .1) / BOARDS
    shelf.box((wide - .004, TOP - SHELVES[0], .016), (-W / 2 + .05 + (k + .5) * wide, (TOP + SHELVES[0]) / 2, BACK + .008), lit(SAGE, 1 + .05 * ((k * 5) % 3 - 1)),
              bevel=.003, spread=.03, skip=("-z",))

for k, y in enumerate(SHELVES):
    shelf.box((W - .1, .032, DEEP - .02), (0, y - .016, BACK + DEEP / 2), lit(PINE, 1 + .03 * (k % 2)), bevel=.007, shade=(.86, 1.05))
    shelf.box((W - .1, .045, .022), (0, y - .04, FRONT - .011), lit(PINE, .9), bevel=.006)
    edging = [(-(W - .1) / 2, 0)] + [((W - .1) * (k / 72 - .5), -.032 - .016 * abs(sin(pi * 12 * k / 72))) for k in range(73)] + [((W - .1) / 2, 0)]
    shelf.slab(edging, .004, (0, y - .002, FRONT + .002), lit(LINEN, 1.04), shade=(.86, 1.02), part="Flat")
    for x in (-(W - .1) / 2 + .04, (W - .1) / 2 - .04):
        shelf.nail((x, y - .022, FRONT + .007), (0, 0, 1), .005, BRASS)
    if k:
        for x in SLOTS:
            shelf.tube([(x, y - .032, BACK + .2), (x, y - .06, BACK + .2), (x + .012, y - .066, BACK + .2)], [.003] * 3, BRASS, sides=4, part="Gloss")

for k, (wide, y, deep, tall) in enumerate(((W + .02, TOP + .015, DEEP + .02, .03), (W + .08, TOP + .05, DEEP + .05, .04))):
    shelf.box((wide, tall, deep), (0, y, BACK + deep / 2), lit(OAK, .96 + .06 * k), bevel=.008 + .004 * k)
for x in SLOTS:
    shelf.tube([(x, TOP, BACK + .2), (x, TOP - .06, BACK + .2), (x + .012, TOP - .066, BACK + .2)], [.003] * 3, BRASS, sides=4, part="Gloss")
shelf.box((W - .1, .05, .02), (0, TOP - .025, FRONT - .01), lit(WALNUT, 1.1), bevel=.006)
shelf.box((.24, .1, .006), (0, SHELVES[0] - .11, FRONT + .002), rgb(0xe8dcc2), bevel=.002, part="Flat")
shelf.box((.2, .07, .004), (0, SHELVES[0] - .11, FRONT + .006), lit(rgb(0xe8dcc2), 1.06), skip=("-z",), part="Flat")

shelf.export()
