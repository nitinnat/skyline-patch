from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, CREAM, DARK, FLOOR, IRON, LINEN, OAK, PINE, Piece, lit, rgb, spun

# The shed's pressing bench under the east window: a pine top of three planks on square legs, with a stretcher and a
# slatted shelf below holding spare press boards, a bundle of blotting paper and a ball of twine. On its top stands an
# oak flower press, two boards with a stack of blotting sheets and corrugated card between, held by four brass bolts
# with wing nuts and buckled round with two leather straps. Beside it a sheet of blotting paper with flowers laid out to
# press, tweezers, and a jar of cut stems waiting their turn. The frame is the larder's: x along the wall, the middle
# of the bench's two tiles at the origin, the wall at z = -.31.
press = Piece(713)
W, DEEP, TOP = 1.8, .6, .9
BACK = -.3
BLOTTER = rgb(0xece2cf)
CARD = rgb(0xb89a6c)
LEATHER = rgb(0x6a4128)
GLASS = rgb(0xc9d8d2)
STEM = rgb(0x5f7d45)
PETALS = [rgb(c) for c in (0xc98bb9, 0x8c7bc4, 0xe8c25a, 0xd9707a, 0xf2efe6)]

for k in range(3):
    plank = DEEP / 3
    press.board((W, .045, plank - .006), (0, TOP - .0225, BACK + (k + .5) * plank), lit(PINE, 1 + .05 * (k - 1)), wobble=.003,
                bevel=.006)
press.board((W - .04, .08, .03), (0, TOP - .085, BACK + DEEP - .03), OAK, wobble=.002, bevel=.006)
for x in (-W / 2 + .06, W / 2 - .06):
    for z in (BACK + .05, BACK + DEEP - .06):
        press.board((.06, TOP - .05 - FLOOR, .06), (x, FLOOR + (TOP - .05 - FLOOR) / 2, z), DARK, wobble=.002, bevel=.008)
    press.board((.04, .05, DEEP - .14), (x, .32, BACK + DEEP / 2), DARK, wobble=.003, bevel=.006)
press.board((W - .16, .05, .035), (0, .32, BACK + .05), DARK, wobble=.003, bevel=.006)
for k in range(4):
    press.board((W - .16, .025, .11), (0, .3, BACK + .1 + k * .125), lit(OAK, .95 + .04 * (k % 2)), wobble=.004, bevel=.004)

# Spare boards, a bundle of blotting paper tied with twine and the twine's ball on the shelf.
SHELF = .3125
for k, turn in enumerate((.04, -.03)):
    press.box((.3, .018, .3), (-.55, SHELF + .009 + k * .019, 0), lit(OAK, .9 + .06 * k), spun(turn), bevel=.003)
for k in range(9):
    press.box((.36, .006, .27), (.05 + press.random.uniform(-.008, .008), SHELF + .003 + k * .0065, .02), lit(BLOTTER, .9 + .015 * (k % 3)),
              spun(press.random.uniform(-.03, .03)), spread=.02)
for x in (-.06, .16):
    press.box((.012, .066, .285), (x, SHELF + .03, .02), rgb(0xc9ad7a), spread=.02)
press.blob((.52, SHELF + .045, -.02), (.05, .045, .05), rgb(0xc9ad7a), sides=10, rings=5, lumps=.04)

# The press: a base board, sheets of blotting paper and card in turn, a top board, the bolts with wing nuts, and two
# straps buckled over the top.
PX, SIDE = -.3, .36
press.box((SIDE, .022, SIDE), (PX, TOP + .011, 0), lit(OAK, .92), bevel=.004, shade=(.85, 1))
y = TOP + .022
for k in range(10):
    thick = .007 if k % 2 else .004
    color = CARD if k % 2 else BLOTTER
    press.box((SIDE - .03, thick, SIDE - .03), (PX + press.random.uniform(-.004, .004), y + thick / 2, press.random.uniform(-.004, .004)),
              lit(color, .94 + .04 * (k % 3)), spread=.02)
    y += thick
press.box((SIDE, .022, SIDE), (PX, y + .011, 0), OAK, bevel=.004, shade=(.9, 1.06))
top = y + .022
for dx in (-1, 1):
    for dz in (-1, 1):
        at = Vector((PX + dx * (SIDE / 2 - .03), 0, dz * (SIDE / 2 - .03)))
        press.tube([at + Vector((0, TOP, 0)), at + Vector((0, top + .05, 0))], [.007, .007], BRASS, sides=8, part="Gloss",
                   flat=Vector((1, 0, 0)))
        press.lathe([(.016, top, BRASS), (.016, top + .008, BRASS), (.009, top + .012, BRASS), (.008, top + .02, BRASS)],
                    (at.x, 0, at.z), sides=10, part="Gloss")
        for side in (-1, 1):
            wing = Vector((at.x + side * .018, top + .022, at.z))
            press.box((.022, .018, .005), wing, BRASS, spun(pi / 4 * dx * dz), bevel=.002, part="Gloss")
STRAP = .03
for dz in (-.085, .085):
    loop = [(PX - SIDE / 2 - .004, TOP - .002), (PX - SIDE / 2 - .004, top + .004), (PX + SIDE / 2 + .004, top + .004),
            (PX + SIDE / 2 + .004, TOP - .002)]
    for (ax, ay), (bx, by) in zip(loop, loop[1:]):
        mid = Vector(((ax + bx) / 2, (ay + by) / 2, dz))
        press.box((abs(bx - ax) + .006, abs(by - ay) + .006, STRAP), mid, lit(LEATHER, 1.05 if ay == by else .9), bevel=.002, spread=.03)
    press.box((.032, .004, STRAP + .012), (PX + .08, top + .008, dz), BRASS, bevel=.0015, part="Gloss")
    press.box((.018, .003, STRAP - .008), (PX + .08, top + .011, dz), lit(LEATHER, .8), spread=0)
    press.box((.07, .005, STRAP - .002), (PX + .135, top + .007, dz), lit(LEATHER, 1.1), bevel=.0015, spread=.02)


# A flower laid flat: `petals` round a middle, `wide` across, turned by `turn`.
def flat_flower(at, wide, petals, color, middle, turn):
    for k in range(petals):
        a = turn + tau * k / petals
        centre = Vector((at[0] + cos(a) * wide * .3, at[1], at[2] + sin(a) * wide * .3))
        press.box((wide * .42, .0015, wide * .22), centre, lit(color, .95 + .1 * (k % 2)), spun(-a), bevel=.0005, spread=.02)
    press.disc(Vector((at[0], at[1] + .0012, at[2])), Vector((0, 1, 0)), wide * .12, middle, sides=8)


# The sheet of blotting paper with flowers laid out on it, a fern frond and a stem with leaves, and the tweezers.
SX = .22
press.box((.36, .004, .28), (SX, TOP + .002, .02), lit(BLOTTER, 1.04), spun(.06), spread=.01)
for k, (dx, dz) in enumerate(((-.1, -.06), (.02, -.08), (.11, .0), (-.05, .06), (.06, .08))):
    flat_flower((SX + dx, TOP + .0055, .02 + dz), .05 + .01 * (k % 2), 5 + k % 2, PETALS[k], rgb(0xd8b04a), k * .7)
press.tube([(SX - .14, TOP + .006, .1), (SX - .09, TOP + .006, .03), (SX - .03, TOP + .006, -.02)], [.0022] * 3, STEM, sides=4)
for k in range(5):
    at = Vector((SX - .13 + k * .022, TOP + .0058, .085 - k * .016))
    for side in (-1, 1):
        press.box((.022, .0012, .009), at + Vector((side * .006, 0, side * .008)), lit(STEM, 1.05), spun(.9 * side), spread=.02)
for side in (-1, 1):
    press.box((.11, .003, .006), (SX + .2, TOP + .004, -.1 + side * .004), lit(IRON, 1.6), spun(side * .04 + .3), part="Gloss")

# A jar of cut stems, waiting their turn in the press.
JX, JZ = .7, -.06
press.lathe([(.05, TOP, GLASS), (.055, TOP + .01, GLASS), (.056, TOP + .12, GLASS), (.048, TOP + .14, lit(GLASS, 1.05)),
             (.044, TOP + .15, lit(GLASS, 1.1))], (JX, 0, JZ), sides=14, part="Gloss")
press.lathe([(.05, TOP + .005, rgb(0x9fb8b0)), (.05, TOP + .07, rgb(0x9fb8b0)), (.001, TOP + .071, rgb(0x9fb8b0))], (JX, 0, JZ), sides=12,
            part="Gloss")
for k in range(7):
    a = tau * k / 7 + press.random.uniform(-.2, .2)
    lean = press.random.uniform(.06, .14)
    tip = Vector((JX + cos(a) * lean, TOP + press.random.uniform(.3, .4), JZ + sin(a) * lean * .8))
    press.tube([Vector((JX + cos(a) * .015, TOP + .02, JZ + sin(a) * .015)), (Vector((JX, TOP + .16, JZ)) + tip) / 2, tip], [.003, .0028, .0022],
               STEM, sides=4)
    press.blob(tip + Vector((0, .012, 0)), (.028, .02, .028), PETALS[k % len(PETALS)], sides=7, rings=3, lumps=.25)
    press.blob(tip + Vector((0, .02, 0)), (.008, .006, .008), rgb(0xd8b04a), sides=5, rings=2, lumps=.1)
press.tube([(JX - .09, TOP + .003, JZ + .14), (JX + .02, TOP + .003, JZ + .16)], [.003, .003], STEM, sides=4)
press.blob((JX - .09, TOP + .012, JZ + .14), (.022, .012, .022), PETALS[1], sides=6, rings=2, lumps=.2)
press.box((.16, .004, .1), (JX - .02, TOP + .002, .2), lit(LINEN, .95), spun(-.2), spread=.01)
press.box((.06, .03, .04), (-.78, TOP + .015, .18), lit(CREAM, .9), bevel=.004)

press.export()
