from mathutils import Vector

from kit import BRASS, CREAM, DUSK, FLOOR, IRON, OAK, Piece, lit, spun

# An oak blanket chest: a frame-and-panel front either side of a middle stile, a moulded plinth on turned bun feet, a
# boarded lid with an overhang bound by two iron straps, a brass lock plate and an iron drop handle at each end. Two
# folded wool blankets lie on its lid, the upper one striped.
chest = Piece(447_6)
W, D = .86, .46
LOW, LID = .13, .5
FRONT = D / 2

for x in (-1, 1):
    for z in (-1, 1):
        chest.lathe([(.03, FLOOR - .005, lit(OAK, .74)), (.046, FLOOR + .022, lit(OAK, .84)), (.048, FLOOR + .045, lit(OAK, .9)),
                     (.032, FLOOR + .07, lit(OAK, .8)), (.036, LOW, lit(OAK, .8))], (x * (W / 2 - .06), 0, z * (D / 2 - .06)), sides=12)
chest.box((W, LID - LOW, D), (0, (LID + LOW) / 2, 0), lit(OAK, .9), bevel=.01, shade=(.86, 1.02))
chest.box((W + .034, .05, D + .034), (0, LOW + .025, 0), OAK, bevel=.014, shade=(.84, 1.06))
for x0, x1 in ((-W / 2 + .01, -.04), (.04, W / 2 - .01)):
    chest.front(x0, LOW + .07, x1, LID - .025, FRONT, OAK, rail=.055)
chest.box((.085, LID - LOW - .095, .034), (0, (LID + LOW) / 2 + .022, FRONT + .017), OAK, bevel=.006, shade=(.9, 1.04), skip=("-z",))
for side in (-1, 1):
    for y in (LOW + .1, LID - .055):
        chest.nail((side * (W / 2 - .037), y, FRONT + .036), (0, 0, 1), .006, lit(OAK, .5))

chest.box((W + .02, .016, D + .02), (0, LID + .006, 0), lit(OAK, .82), bevel=.005)
for k in range(3):
    chest.box((W + .06, .04, (D + .06) / 3 - .004), (0, LID + .034, (k - 1) * (D + .06) / 3), lit(OAK, 1 + .05 * (k - 1)), bevel=.01,
              shade=(.92, 1.08), spread=.03)
TOP = LID + .054
for x in (-.3, .3):
    chest.box((.042, .008, D + .07), (x, TOP + .002, 0), IRON, bevel=.003, part="Gloss", spread=.02)
    chest.box((.042, .15, .008), (x, TOP - .07, FRONT + .034), IRON, bevel=.003, part="Gloss", spread=.02)
    chest.slab([(-.021, 0), (.021, 0), (0, -.045)], .008, (x, TOP - .145, FRONT + .034), IRON, part="Gloss", spread=.02)
    for y, z in ((TOP + .007, .14), (TOP + .007, -.12), (TOP - .03, FRONT + .039), (TOP - .11, FRONT + .039)):
        chest.nail((x, y, z), (0, 0, 1) if z > FRONT else (0, 1, 0), .007, lit(IRON, 1.6))
chest.slab([(-.03, .04), (.03, .04), (.03, -.02), (0, -.05), (-.03, -.02)], .008, (0, LID - .07, FRONT + .038), BRASS, bevel=.003, part="Gloss")
chest.nail((0, LID - .062, FRONT + .043), (0, 0, 1), .007, lit(IRON, .8))
chest.box((.006, .022, .002), (0, LID - .082, FRONT + .0435), lit(IRON, .8), spread=0, skip=("-z",))
for side in (-1, 1):
    x = side * W / 2
    chest.tube([(x, .37, -.085), (x + side * .024, .365, -.085), (x + side * .03, .3, -.05), (x + side * .03, .3, .05), (x + side * .024, .365, .085),
                (x, .37, .085)], [.007] * 6, IRON, sides=5, part="Gloss", flat=Vector((1, 0, 0)))
    for z in (-.085, .085):
        chest.box((.008, .05, .04), (x + side * .004, .37, z), IRON, bevel=.003, part="Gloss", spread=0)

turn = spun(.07)
for k in range(3):
    chest.cushion((.5, .03, .34), (-.12, TOP + .019 + k * .027, -.01), lit(CREAM, .96 + .03 * k), turn, round=.013, puff=.004)
turn = spun(-.05)
for k in range(3):
    chest.cushion((.44, .027, .3), (-.1, TOP + .1 + k * .024, 0), lit(DUSK, .96 + .04 * k), turn, round=.012, puff=.004)
for x in (-.17, -.13, .13, .17):
    chest.box((.022, .003, .27), Vector((-.1, TOP + .1625, 0)) + turn.to_3x3() @ Vector((x, 0, 0)), CREAM, turn, spread=0, skip=("-y",))

chest.export()
