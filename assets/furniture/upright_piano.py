from mathutils import Vector

from kit import BRASS, CREAM, FLOOR, Piece, SAGE, WALNUT, lit, rgb, spun

# An upright piano in polished mahogany two tiles long against the wall: a panelled case under a moulded lid, its fall
# board open on fifty-two ivory keys and their sharps in black, the cheeks either side carried down on square legs to the floor, a
# music desk with an open score, a lower panel with two brass pedals beneath it, and on its lid a potted fern beside
# a framed photograph and a brass candlestick.
piano = Piece(650_8)
WOOD = rgb(0x4e3224)
IVORY = rgb(0xf3ecdc)
EBONY = rgb(0x1e1a18)
W, H, D = 1.5, 1.28, .32
BACK = -.47
FRONT = BACK + D
KEYS_Y = .74
KEYS_D = .17
z = BACK + D / 2

piano.box((W, H - FLOOR, D), (0, (H + FLOOR) / 2, z), WOOD, bevel=.02, part="Gloss", shade=(.82, 1.05))
piano.box((W + .06, .04, D + .05), (0, H + .02, z + .01), lit(WOOD, 1.1), bevel=.015, part="Gloss")
piano.box((W + .02, .02, D + .02), (0, H - .005, z), lit(WOOD, .9), bevel=.006, part="Gloss")
piano.front(-W / 2 + .08, KEYS_Y + .3, W / 2 - .08, H - .06, FRONT, WOOD, rail=.06)
piano.front(-W / 2 + .1, FLOOR + .1, W / 2 - .1, KEYS_Y - .1, FRONT, lit(WOOD, .95), rail=.07)
piano.box((W - .04, .05, .03), (0, FLOOR + .05, FRONT + .01), lit(WOOD, .85), bevel=.01, part="Gloss")
for x in (-.08, .08):
    piano.box((.03, .014, .09), (x, FLOOR + .1, FRONT + .045), BRASS, bevel=.005, part="Gloss")

for side in (-1, 1):
    x = side * (W / 2 - .04)
    piano.box((.08, .06, KEYS_D + .1), (x, KEYS_Y + .02, FRONT + (KEYS_D + .1) / 2), lit(WOOD, 1.05), bevel=.015, part="Gloss")
    piano.box((.07, KEYS_Y - FLOOR - .02, .07), (x, (KEYS_Y + FLOOR) / 2 - .01, FRONT + .14), WOOD, bevel=.015, part="Gloss", shade=(.85, 1.05))
    piano.box((.09, .04, .12), (x, FLOOR + .02, FRONT + .12), lit(WOOD, 1.08), bevel=.012, part="Gloss")
piano.box((W - .16, .05, KEYS_D + .06), (0, KEYS_Y - .03, FRONT + (KEYS_D + .06) / 2), lit(WOOD, .95), bevel=.012, part="Gloss")

whites = 52
width = (W - .2) / whites
for k in range(whites):
    x = -W / 2 + .1 + (k + .5) * width
    piano.box((width - .002, .022, KEYS_D), (x, KEYS_Y + .011, FRONT + KEYS_D / 2 + .005), lit(IVORY, 1 - .02 * (k % 2)), bevel=.002,
              part="Gloss", spread=.01, skip=("-y",))
for k in range(whites - 1):
    if k % 7 in (2, 6):
        continue
    x = -W / 2 + .1 + (k + 1) * width
    piano.box((width * .56, .02, KEYS_D * .6), (x, KEYS_Y + .032, FRONT + KEYS_D * .3 + .005), EBONY, bevel=.003, part="Gloss", spread=.02)
piano.box((W - .16, .04, .025), (0, KEYS_Y + .04, FRONT + .0125), lit(WOOD, 1.08), bevel=.008, part="Gloss")
piano.box((.22, .006, .012), (0, KEYS_Y + .04, FRONT + .026), lit(rgb(0xd8c690), 1), spread=0)

desk = spun(-.22, "X")
music = Vector((0, KEYS_Y + .2, FRONT + .07))
piano.box((.8, .26, .025), music + desk.to_3x3() @ Vector((0, .03, 0)), lit(WOOD, 1.05), desk, bevel=.008, part="Gloss")
piano.box((.8, .03, .05), music + Vector((0, -.1, .03)), lit(WOOD, 1.05), bevel=.008, part="Gloss")
for side in (-1, 1):
    piano.box((.26, .3, .003), music + desk.to_3x3() @ Vector((side * .132, .06, .016)), lit(CREAM, 1.02), desk, spread=0)
    for k in range(6):
        piano.box((.2, .002, .001), music + desk.to_3x3() @ Vector((side * .132, -.03 + k * .04, .0185)), rgb(0x4a4440), desk, spread=0,
                  skip=("-z",))

pot = Vector((.5, H + .04, z))
piano.clay_pot(pot, .085, .14)
piano.pothos(pot + Vector((0, .126, 0)), .3, "growing", seed=71, turn=.4)
photo = Vector((-.42, H + .04, z - .04))
tilt = spun(.2) @ spun(-.15, "X")
piano.box((.18, .22, .02), photo + Vector((0, .11, 0)), BRASS, tilt, bevel=.006, part="Gloss")
piano.box((.14, .18, .004), photo + Vector((0, .11, 0)) + tilt.to_3x3() @ Vector((0, 0, .011)), rgb(0xbfd6dd), tilt, spread=0)
piano.box((.14, .06, .004), photo + Vector((0, .05, 0)) + tilt.to_3x3() @ Vector((0, 0, .012)), lit(SAGE, .9), tilt, spread=0)
candle = Vector((-.62, H + .04, z + .02))
piano.lathe([(.05, 0, lit(BRASS, .8)), (.055, .01, BRASS), (.02, .03, lit(BRASS, 1.2)), (.012, .1, BRASS), (.025, .12, lit(BRASS, 1.2)),
             (.022, .13, BRASS)], candle, sides=14, part="Gloss")
piano.lathe([(.013, .13, CREAM), (.013, .26, lit(CREAM, 1.05)), (.006, .265, CREAM)], candle, sides=10)

piano.export()
