from math import cos, pi, sin, tau

from mathutils import Vector

from kit import BRASS, CREAM, FLOOR, IRON, Piece, WALNUT, lit, rgb, spun

# A walnut longcase clock against the wall: a plinth on bracket feet, a trunk whose long door is glazed on the brass
# pendulum and the two weights hanging beside it, and a hood with columns either side of a painted arch dial, under a
# broken-arch pediment with three brass finials. Its hands stand at ten past ten.
clock = Piece(650_3)
BACK = -.42
INK = rgb(0x2e2622)
BASE = (.5, .36, .32)
TRUNK = (.4, 1.04, .25)
HOOD = (.5, .5, .3)
z0 = BACK + BASE[2] / 2


def at(y, depth):
    return Vector((0, y, BACK + depth / 2))


for sx in (-1, 1):
    for sz in (BACK + .05, BACK + BASE[2] - .04):
        clock.slab([(-.05, 0), (.05, 0), (.05, .07), (-.02, .07), (-.05, .035)] if sx < 0 else [(-.05, 0), (.05, 0), (.05, .035), (.02, .07), (-.05, .07)],
                   .08, (sx * (BASE[0] / 2 - .05), FLOOR, sz), lit(WALNUT, .85), bevel=.006)
clock.box((BASE[0], BASE[1] - .07, BASE[2]), at(FLOOR + .07 + (BASE[1] - .07) / 2, BASE[2]), WALNUT, bevel=.012, shade=(.86, 1.04))
clock.front(-BASE[0] / 2 + .06, FLOOR + .12, BASE[0] / 2 - .06, FLOOR + BASE[1] - .05, BACK + BASE[2], WALNUT, rail=.04)
y = FLOOR + BASE[1]
for k, (grow, tall) in enumerate(((.04, .025), (.02, .02))):
    clock.box((BASE[0] + grow, tall, BASE[2] + grow), at(y + tall / 2, BASE[2] + grow / 2), lit(WALNUT, .94 + .06 * k), bevel=.008)
    y += tall

trunk_low = y
clock.box(TRUNK, at(y + TRUNK[1] / 2, TRUNK[2]), WALNUT, bevel=.01, shade=(.9, 1.04), skip=("+z",))
front = BACK + TRUNK[2]
door = (TRUNK[0] - .08, TRUNK[1] - .12)
dy = y + TRUNK[1] / 2
for x0, x1, y0, y1 in ((-TRUNK[0] / 2, TRUNK[0] / 2, dy + door[1] / 2, y + TRUNK[1]), (-TRUNK[0] / 2, TRUNK[0] / 2, y, dy - door[1] / 2),
                       (-TRUNK[0] / 2, -door[0] / 2, dy - door[1] / 2, dy + door[1] / 2), (door[0] / 2, TRUNK[0] / 2, dy - door[1] / 2, dy + door[1] / 2)):
    clock.box((x1 - x0, y1 - y0, .012), ((x0 + x1) / 2, (y0 + y1) / 2, front - .006), WALNUT, spread=.02)
pane = (door[0] - .1, door[1] - .14)
py = dy + .02
for x0, x1, y0, y1 in ((-door[0] / 2, door[0] / 2, py + pane[1] / 2, dy + door[1] / 2), (-door[0] / 2, door[0] / 2, dy - door[1] / 2, py - pane[1] / 2),
                       (-door[0] / 2, -pane[0] / 2, py - pane[1] / 2, py + pane[1] / 2), (pane[0] / 2, door[0] / 2, py - pane[1] / 2, py + pane[1] / 2)):
    clock.box((x1 - x0, y1 - y0, .02), ((x0 + x1) / 2, (y0 + y1) / 2, front + .01), lit(WALNUT, 1.04), bevel=.005)
for x in (-1, 1):
    clock.box((.006, pane[1], .004), (x * pane[0] / 2, py, front + .021), lit(BRASS, .9), part="Gloss", spread=0)
inside = front - .05
clock.box((pane[0] + .02, pane[1] + .02, .004), (0, py, front - .13), lit(WALNUT, .45), spread=0, skip=("-z",))
for sx in (-1, 1):
    clock.box((.004, pane[1] + .02, .13), (sx * (pane[0] / 2 + .01), py, front - .065), lit(WALNUT, .55), spread=0)
rod_top = Vector((0, y + TRUNK[1] - .04, inside))
bob = Vector((.02, y + .3, inside))
clock.tube([rod_top, bob], [.004, .004], BRASS, sides=5, part="Gloss", flat=Vector((0, 0, 1)))
clock.roundel([(.055, 0, lit(BRASS, .85)), (.05, .006, lit(BRASS, 1.25)), (.025, .01, BRASS)], bob - Vector((0, 0, .005)), sides=20, part="Gloss")
for x in (-.1, .1):
    clock.tube([Vector((x, y + TRUNK[1] - .06, inside - .03)), Vector((x, y + .62, inside - .03))], [.0015, .0015], rgb(0x8a8a86), sides=4)
    clock.lathe([(.022, 0, lit(BRASS, .85)), (.026, .01, BRASS), (.026, .17, lit(BRASS, 1.2)), (.02, .18, BRASS), (.004, .19, BRASS)],
                (x, y + .44, inside - .03), sides=12, part="Gloss")
clock.box((.05, .07, .01), (.12, dy, front + .024), BRASS, bevel=.003, part="Gloss")
clock.box((.008, .022, .002), (.12, dy, front + .03), INK, spread=0, skip=("-z",))
y += TRUNK[1]

for k, (grow, tall) in enumerate(((.02, .02), (.05, .03))):
    clock.box((TRUNK[0] + grow * 2, tall, TRUNK[2] + grow), at(y + tall / 2, TRUNK[2] + grow), lit(WALNUT, .96 + .05 * k), bevel=.008)
    y += tall

hood_low = y
clock.box(HOOD, at(y + HOOD[1] / 2, HOOD[2]), lit(WALNUT, .92), bevel=.012)
hood_front = BACK + HOOD[2]
for sx in (-1, 1):
    x = sx * (HOOD[0] / 2 - .035)
    clock.tube([(x, y + .02, hood_front + .005), (x, y + HOOD[1] - .02, hood_front + .005)], [.016, .016], lit(WALNUT, 1.08), sides=10)
    for cap in (y + .01, y + HOOD[1] - .01):
        clock.lathe([(.022, -.012, BRASS), (.026, 0, lit(BRASS, 1.25)), (.022, .012, BRASS)], (x, cap, hood_front + .005), sides=10, part="Gloss")

face = Vector((0, y + .2, hood_front + .004))
R = .17
square = [(-R, -R), (R, -R), (R, .02)] + [(R * cos(a), .02 + R * sin(a)) for a in (pi * k / 12 for k in range(1, 12))] + [(-R, .02)]
clock.slab([(x * 1.08, y * 1.06) for x, y in square], .008, face + Vector((0, 0, .002)), BRASS, part="Gloss", spread=0)
clock.slab(square, .006, face + Vector((0, 0, .007)), CREAM, spread=0, shade=(.96, 1.02))
arch = Vector((0, face.y + .02 + R * .5, face.z + .011))
clock.roundel([(.075, 0, rgb(0x5d7a9a)), (.075, .002, rgb(0x7f98b4))], arch, sides=24, part="Gloss")
clock.roundel([(.03, 0.003, rgb(0xf3e6b0)), (.026, .004, rgb(0xfff2c8))], arch + Vector((.03, .02, 0)), sides=14)
dial = Vector((0, face.y - .03, face.z + .011))
clock.roundel([(.13, 0, lit(CREAM, .98)), (.125, .001, CREAM)], dial, sides=36, part="Gloss")
clock.roundel([(.122, .0015, INK), (.118, .0015, INK)], dial, sides=36, cap=False)
clock.roundel([(.09, .0015, INK), (.087, .0015, INK)], dial, sides=36, cap=False)
for hour in range(12):
    a = tau * hour / 12
    clock.box((.008 if hour % 3 else .012, .026, .002), dial + Vector((sin(a), cos(a), 0)) * .104 + Vector((0, 0, .002)), INK, spun(-a, "Z"),
              spread=0, skip=("-z",))
for turn, shape, z in ((305, [(-.006, -.016), (.006, -.016), (.003, .05), (.009, .062), (0, .08), (-.009, .062), (-.003, .05)], .004),
                       (60, [(-.004, -.02), (.004, -.02), (.0025, .085), (.006, .096), (0, .115), (-.006, .096), (-.0025, .085)], .007)):
    clock.slab(shape, .002, dial + Vector((0, 0, z)), IRON, spun(-turn * pi / 180, "Z"), shade=(1, 1), spread=0)
clock.roundel([(.01, .008, BRASS), (.006, .011, lit(BRASS, 1.2))], dial, sides=10, part="Gloss")
for sx in (-1, 1):
    for k in range(2):
        clock.tube([face + Vector((sx * .14, -.17 + k * .02, .012)), face + Vector((sx * .12, -.15 + k * .02, .012))], [.004, .002],
                   lit(BRASS, 1.1), sides=4, part="Gloss")
y += HOOD[1]

clock.box((HOOD[0] + .06, .04, HOOD[2] + .03), at(y + .02, HOOD[2] + .03), lit(WALNUT, 1.04), bevel=.01)
y += .04
for sx in (-1, 1):
    clock.slab([(sx * .04, 0), (sx * .28, 0), (sx * .28, .05), (sx * .18, .16), (sx * .08, .19), (sx * .04, .2)], .06,
               (0, y, BACK + HOOD[2] - .02), lit(WALNUT, .98), bevel=.008)
clock.box((HOOD[0] + .02, .06, HOOD[2] - .04), at(y + .03, HOOD[2] - .04), lit(WALNUT, .9), bevel=.008)
for x, top in ((-.25, y + .07), (0, y + .2), (.25, y + .07)):
    clock.lathe([(.03, 0, lit(WALNUT, .9)), (.03, .03, WALNUT)], (x, top - .03, BACK + HOOD[2] - .04), sides=12)
    clock.lathe([(.008, 0, BRASS), (.024, .02, lit(BRASS, 1.2)), (.018, .05, BRASS), (.006, .07, lit(BRASS, 1.25)), (.008, .08, BRASS),
                 (.001, .11, lit(BRASS, 1.3))], (x, top, BACK + HOOD[2] - .04), sides=12, part="Gloss")

clock.export()
