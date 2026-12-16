from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, FLOOR, IRON, Piece, lit, rgb, spun

# A small enamelled wood stove on a slate hearth: four cast-iron cabriole feet under a firebox in bottle-green enamel,
# rounded at its corners, banded top and bottom in iron, its door framed in iron round a window on the fire, the logs
# and embers the game sets glowing in the evening, with a brass latch and a spin vent below. A flue rises from its back
# through a damper ring to the ceiling, and a copper kettle sits on its hob.
stove = Piece(650_2)
ENAMEL = rgb(0x2f4a3e)
SLATE = rgb(0x5d5c5a)
COPPER = rgb(0xb8734a)
BOX = (.56, .5, .44)
LOW = .26
TOP = LOW + BOX[1]
FRONT = BOX[2] / 2
FLUE = Vector((0, 0, -.1))

stove.box((.9, .04, .9), (0, FLOOR + .02, 0), SLATE, bevel=.012, shade=(.8, 1.05), spread=.03)
for x in (-.32, 0, .32):
    stove.box((.002, .002, .9), (x, FLOOR + .0405, 0), lit(SLATE, .7), spread=0, skip=("-y",))
for sx in (-1, 1):
    for sz in (-1, 1):
        base = Vector((sx * .22, FLOOR + .04, sz * .17))
        out = Vector((sx * .05, 0, sz * .04))
        stove.tube([base + out + Vector((0, .002, 0)), base + out * .7 + Vector((0, .05, 0)), base + out * .2 + Vector((0, .13, 0)),
                    base + Vector((0, LOW - FLOOR - .04, 0))], [.03, .022, .026, .04], IRON, sides=8, part="Gloss")

stove.box((BOX[0] + .04, .05, BOX[2] + .04), (0, LOW + .025, 0), IRON, bevel=.015, part="Gloss", shade=(.8, 1.1))
stove.box(BOX, (0, LOW + BOX[1] / 2, 0), ENAMEL, bevel=.05, part="Gloss", shade=(.82, 1.06))
stove.box((BOX[0] + .06, .045, BOX[2] + .06), (0, TOP + .0225, 0), IRON, bevel=.015, part="Gloss", shade=(.85, 1.15))
stove.box((BOX[0] + .02, .012, BOX[2] + .02), (0, TOP + .051, 0), lit(IRON, 1.2), bevel=.004, part="Gloss")
for sx in (-1, 1):
    stove.box((.012, BOX[1] - .1, .3), (sx * (BOX[0] / 2 + .004), LOW + BOX[1] / 2, 0), lit(ENAMEL, 1.12), bevel=.004, part="Gloss")

DOOR = (.38, .32)
WIN = (.26, .17)
dy = LOW + .06 + DOOR[1] / 2
wy = dy + .03
top = dy + DOOR[1] / 2
bottom = dy - DOOR[1] / 2
for y0, y1 in ((wy + WIN[1] / 2, top), (bottom, wy - WIN[1] / 2)):
    stove.box((DOOR[0], y1 - y0, .03), (0, (y0 + y1) / 2, FRONT + .015), IRON, bevel=.008, part="Gloss", shade=(.85, 1.1))
for sx in (-1, 1):
    w = (DOOR[0] - WIN[0]) / 2
    stove.box((w, WIN[1] + .01, .03), (sx * (WIN[0] + w) / 2, wy, FRONT + .015), IRON, bevel=.008, part="Gloss")
for x, y, w, h in ((0, WIN[1] / 2 + .012, WIN[0] + .05, .024), (0, -WIN[1] / 2 - .012, WIN[0] + .05, .024),
                   (-WIN[0] / 2 - .012, 0, .024, WIN[1]), (WIN[0] / 2 + .012, 0, .024, WIN[1])):
    stove.box((w, h, .012), (x, wy + y, FRONT + .036), lit(IRON, 1.3), bevel=.004, part="Gloss", skip=("-z",))
for x in (-.045, .045):
    stove.box((.008, WIN[1], .008), (x, wy, FRONT + .028), lit(IRON, 1.3), part="Gloss", spread=0)
fire = Vector((0, wy - WIN[1] / 2, FRONT - .01))
stove.box((WIN[0] + .02, WIN[1] + .02, .004), (0, wy, FRONT + .002), rgb(0x2a140a), part="Ember", spread=0, skip=("-z",))
stove.blob(fire + Vector((0, .015, .012)), (.12, .022, .012), rgb(0x3a1a0c), sides=10, rings=2, lumps=.25, part="Ember")
for k, (dx, turn) in enumerate(((-.03, .25), (.04, -.2), (0, .05))):
    a = fire + Vector((dx - .08, .04 + .02 * (k == 2), .016))
    b = a + spun(turn, "Z").to_3x3() @ Vector((.16, 0, 0))
    stove.tube([a, b], [.016, .015], rgb(0x4a2a18), sides=7, part="Ember")
for k in range(5):
    stove.flame(fire + Vector((-.08 + k * .04, .05, .018)), .06 + .03 * sin(k * 2.1) ** 2, (.008 * (k - 2), 0), .016, part="Ember")
stove.box((.03, .05, .03), (.165, wy, FRONT + .045), BRASS, bevel=.008, part="Gloss")
stove.tube([(.165, wy, FRONT + .06), (.175, wy - .06, FRONT + .07)], [.008, .007], BRASS, sides=6, part="Gloss")
for z in (-1, 1):
    stove.lathe([(.018, -.02, IRON), (.02, .02, lit(IRON, 1.3))], (-DOOR[0] / 2 - .01, dy + z * .1, FRONT + .015), sides=8, part="Gloss")
vent = Vector((0, LOW + .045, FRONT + .03))
stove.roundel([(.05, 0, lit(IRON, .9)), (.05, .012, lit(IRON, 1.3)), (.012, .02, BRASS)], vent - Vector((0, 0, .01)), sides=16, part="Gloss")
for k in range(6):
    a = tau * k / 6
    stove.disc(vent + Vector((cos(a) * .03, sin(a) * .03, .0125)), (0, 0, 1), .007, lit(IRON, .5), sides=8, part="Gloss")

flue = Vector((0, TOP + .05, -.1))
stove.lathe([(.11, 0, IRON), (.11, .03, lit(IRON, 1.2)), (.085, .05, IRON), (.08, .09, lit(IRON, 1.1))], flue, sides=18, part="Gloss")
stove.tube([flue + Vector((0, .08, 0)), flue + Vector((0, 2.97 - flue.y, 0))], [.075, .075], IRON, sides=18, part="Gloss",
           flat=Vector((1, 0, 0)))
for y in (.55, 1.2, 1.85):
    stove.lathe([(.08, -.012, lit(IRON, .9)), (.084, 0, lit(IRON, 1.25)), (.08, .012, IRON)], flue + Vector((0, y, 0)), sides=18, part="Gloss")
stove.tube([flue + Vector((-.1, .3, 0)), flue + Vector((.12, .3, 0))], [.008, .008], IRON, sides=6, part="Gloss")
stove.lathe([(.012, -.025, BRASS), (.018, 0, lit(BRASS, 1.2)), (.012, .025, BRASS)], flue + Vector((.13, .3, 0)), sides=8, part="Gloss")

kettle = Vector((.1, TOP + .057, .08))
stove.lathe([(.07, 0, lit(COPPER, .8)), (.09, .02, COPPER), (.1, .06, lit(COPPER, 1.15)), (.09, .1, COPPER), (.05, .13, lit(COPPER, 1.1)),
             (.035, .14, COPPER), (.03, .15, lit(COPPER, 1.2)), (.012, .165, BRASS), (.002, .17, BRASS)], kettle, sides=20, part="Gloss")
stove.tube([kettle + Vector((.08, .05, 0)), kettle + Vector((.13, .09, 0)), kettle + Vector((.16, .14, 0))], [.018, .012, .008], COPPER, sides=8,
           part="Gloss")
handle = [kettle + Vector((-.06 + .12 * (1 - cos(pi * t)) / 2, .14 + .1 * sin(pi * t), 0)) for t in (i / 8 for i in range(9))]
stove.tube(handle, [.008] * 9, lit(IRON, 1.1), sides=6, part="Gloss", flat=Vector((0, 0, 1)))

stove.export()
