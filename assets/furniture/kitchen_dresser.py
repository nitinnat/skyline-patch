from math import cos, pi

from mathutils import Vector

from kit import BRASS, FLOOR, OAK, Piece, SAGE, lit, rgb, spun

# A cream-painted kitchen dresser two tiles long against the wall: a base of two drawers over two shaker doors with
# brass knobs under an oak worktop, and a plate rack above it with a back of blue-grey beadboard, two shelves of
# blue-rimmed plates standing behind their rails, mugs hung on hooks beneath, an arcaded valance and a stepped
# cornice. On the worktop stand a crock of wooden spoons, a lidded jar and a banded mixing bowl.
dresser = Piece(447_3)
PAINT, BEAD, RIM = rgb(0xe7dcc6), rgb(0x9fb3b0), rgb(0x6f8fa8)
BACK = -.48
W, DEEP, RACK = 1.64, .44, .22
FRONT = BACK + DEEP
WORK, TOP = .905, 1.92
SHELVES = (1.28, 1.6)

dresser.box((W - .08, .09, DEEP - .04), (0, FLOOR + .045, BACK + DEEP / 2 - .01), lit(PAINT, .78), bevel=.008)
dresser.box((W, .72, DEEP), (0, .5, BACK + DEEP / 2), lit(PAINT, .94), bevel=.012, shade=(.9, 1.02))
for side in (-1, 1):
    x0, x1 = sorted((side * .02, side * (W / 2 - .03)))
    dresser.front(x0, .69, x1, .84, FRONT, PAINT, rail=.03)
    dresser.front(x0, .17, x1, .66, FRONT, PAINT, rail=.07)
    dresser.knob(side * (W / 4 - .005), .765, FRONT + .036, BRASS)
    dresser.knob(side * .09, .44, FRONT + .036, BRASS)
for k in range(3):
    dresser.box((W + .06, .045, (DEEP + .05) / 3 - .003), (0, WORK - .0225, BACK + (k + .5) * (DEEP + .05) / 3), lit(OAK, 1 + .05 * (k - 1)), bevel=.008,
                shade=(.9, 1.06), spread=.03)

rack = BACK + RACK / 2
for side in (-1, 1):
    dresser.box((.04, TOP - WORK, RACK), (side * (W / 2 - .02), (TOP + WORK) / 2, rack), PAINT, bevel=.008, shade=(.92, 1.03))
BOARDS = 12
for k in range(BOARDS):
    wide = (W - .08) / BOARDS
    dresser.box((wide - .004, TOP - WORK - .02, .016), (-W / 2 + .04 + (k + .5) * wide, (TOP + WORK) / 2, BACK + .008), lit(BEAD, 1 + .05 * ((k * 7) % 3 - 1)),
                bevel=.003, spread=.03, skip=("-z",))
for k, (wide, y, deep, tall) in enumerate(((W + .02, TOP + .015, RACK + .02, .03), (W + .07, TOP + .047, RACK + .045, .035))):
    dresser.box((wide, tall, deep), (0, y, BACK + deep / 2), lit(PAINT, .96 + .05 * k), bevel=.008 + .004 * k)
ARCHES, half = 8, W / 2 - .04
arcade = [(-half, 0), (half, 0)] + [(half - 2 * half * k / 48, -.03 - .034 * abs(cos(pi * ARCHES * k / 48))) for k in range(49)]
dresser.slab(arcade, .016, (0, TOP, BACK + RACK - .008), PAINT, shade=(.9, 1.02))

for y in SHELVES:
    dresser.box((W - .08, .028, RACK - .02), (0, y - .014, rack), PAINT, bevel=.006)
    dresser.box((W - .08, .014, .014), (0, y + .07, BACK + RACK - .03), lit(PAINT, 1.02), bevel=.004)
    for k in range(6):
        china = rgb(0xdfe6e8 if (k + (y > 1.4)) % 2 else 0xf3eee3)
        dresser.roundel([(.102, 0, lit(china, .8)), (.1, .008, china), (.09, .009, RIM), (.082, .008, RIM), (.076, .005, china), (.05, .003, lit(china, 1.04))],
                        (-.62 + k * .248, y + .1, BACK + .062), sides=18, part="Gloss", spin=spun(-.2, "X"))
for k, color in enumerate((rgb(0xe9e1cf), rgb(0xc9876a), SAGE, rgb(0xe9e1cf), RIM)):
    dresser.hung_mug((-.56 + k * .28, SHELVES[0] - .028, BACK + RACK - .07), color)

crock, glaze = Vector((-.56, 0, BACK + .2)), rgb(0xc9a77a)
dresser.lathe([(.06, WORK, lit(glaze, .8)), (.075, WORK + .02, glaze), (.08, WORK + .15, lit(glaze, 1.06)), (.074, WORK + .17, glaze),
               (.078, WORK + .185, lit(glaze, 1.1)), (.068, WORK + .185, lit(glaze, .6)), (.064, WORK + .1, lit(glaze, .4))], crock, sides=16, part="Gloss")
for k, (lean, turn) in enumerate(((.05, .3), (.045, 2.4), (.04, 4.4))):
    out = spun(turn).to_3x3() @ Vector((lean, 0, 0))
    head = crock + Vector((0, WORK + .3 + .02 * k, 0)) + out
    dresser.tube([crock + Vector((0, WORK + .1, 0)) + out * .3, head], [.006, .007], lit(OAK, 1.1), sides=5)
    dresser.blob(head + Vector((0, .03, 0)), (.022, .036, .012), lit(OAK, 1.12), sides=6, rings=3, lumps=0)
jar, cream = Vector((-.36, 0, BACK + .22)), rgb(0xefe7d6)
dresser.lathe([(.045, WORK, lit(cream, .8)), (.056, WORK + .015, cream), (.058, WORK + .1, lit(cream, 1.05)), (.046, WORK + .125, cream),
               (.05, WORK + .135, RIM), (.02, WORK + .15, cream), (.016, WORK + .165, lit(cream, 1.1)), (.004, WORK + .17, cream)], jar, sides=14,
              part="Gloss")
bowl = Vector((.42, 0, BACK + .22))
dresser.lathe([(.05, WORK, lit(cream, .8)), (.06, WORK + .01, cream), (.12, WORK + .075, lit(cream, 1.04)), (.132, WORK + .11, cream),
               (.124, WORK + .11, lit(cream, .9)), (.1, WORK + .06, lit(cream, .7)), (.03, WORK + .03, lit(cream, .6))], bowl, sides=20, part="Gloss")
for y in (.045, .065, .085):
    r = .06 + (.12 - .06) * (y - .01) / .065
    dresser.band([(r + .001, WORK + y, RIM), (r + .009, WORK + y + .01, RIM)], bowl, sides=20, part="Gloss")

dresser.export()
