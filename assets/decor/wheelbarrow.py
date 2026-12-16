from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from harvest import pumpkin, ring
from kit import IRON, Piece, lit, rgb

# A barn-red wheelbarrow brought in from the field: a steel pan with a rolled rim on two ash handles, an iron wheel
# with a rubber tyre at the front and two legs at the back, heaped with the harvest: pumpkins, apples, yellow squash
# and a sheaf of wheat tied with red twine.
PAN = rgb(0xa8463a)
RIM = rgb(0x8f3a30)
ASH = rgb(0x9b6b43)
GRIP = rgb(0x3a2a1e)
RUBBER = rgb(0x2c2c2e)
HAY = rgb(0xd9b45a)
APPLE = rgb(0xb8302a)
SQUASH = rgb(0xe8c14a)
WHEAT = rgb(0xd9b45a)
EAR = rgb(0xc9a04a)
WHEEL = Vector((-.35, .145, 0))

barrow = Piece(335)
pick = barrow.random

# The pan: a tray wider at its rim than its floor, its front sloping out over the wheel, with a rolled lip.
top = [Vector(p) for p in ((-.26, .47, -.18), (.26, .47, -.18), (.26, .47, .18), (-.26, .47, .18))]
floor = [Vector(p) for p in ((-.12, .28, -.12), (.18, .28, -.12), (.18, .28, .12), (-.12, .28, .12))]
for k in range(4):
    a, b = k, (k + 1) % 4
    barrow.face([floor[a], floor[b], top[b], top[a]], [lit(PAN, .7), lit(PAN, .7), PAN, PAN])
barrow.face(floor[::-1], [lit(PAN, .55)] * 4)
barrow.face([p - Vector((0, .01, 0)) for p in top], [HAY] * 4, weather=False)
for k in range(4):
    a, b = top[k], top[(k + 1) % 4]
    barrow.tube([a + (a - b).normalized() * .012, b + (b - a).normalized() * .012], [.012, .012], RIM, sides=5,
                flat=Vector((0, 1, 0)))

# The wheel: a tyre round a hub, six spokes, and a fork of iron straps up to the pan.
ring(barrow, WHEEL, (1, 0, 0), (0, 1, 0), .115, .03, RUBBER, segments=18, sides=6)
ring(barrow, WHEEL, (1, 0, 0), (0, 1, 0), .088, .008, IRON, segments=14, sides=4)
barrow.tube([WHEEL - Vector((0, 0, .05)), WHEEL + Vector((0, 0, .05))], [.03, .03], IRON, sides=8, flat=Vector((0, 1, 0)))
for k in range(6):
    a = pi * k / 6
    barrow.box((.17, .01, .01), WHEEL, IRON, Matrix.Rotation(a, 4, "Z"))
for side in (-1, 1):
    barrow.beam(WHEEL + Vector((0, 0, side * .05)), (-.2, .3, side * .13), (.012, .028), IRON, wobble=.002)
    barrow.beam((-.24, .3, side * .14), (.4, .47, side * .2), (.034, .04), ASH, bevel=.01, wobble=.004)
    barrow.tube([(.38, .465, side * .2), (.47, .49, side * .2)], [.023, .024], GRIP, sides=8, flat=Vector((0, 0, 1)))
    barrow.beam((.18, .4, side * .17), (.24, 0, side * .18), (.022, .022), IRON, wobble=.002)
    barrow.box((.06, .012, .03), (.24, .006, side * .18), IRON, bevel=.004)

# The harvest heaped in the pan.
pumpkin(barrow, (-.06, .43, .04), .1, rgb(0xe0782a), rings=5)
pumpkin(barrow, (.12, .43, -.05), .085, rgb(0xf0a443), lobes=8, rings=5)
for x, z in ((.15, .07), (.1, .11), (-.12, -.07), (.19, .03), (-.17, 0)):
    barrow.blob((x, .5, z * .8), (.04, .036, .04), lit(APPLE, pick.uniform(.9, 1.1)), sides=7, rings=3, lumps=.03)
for x, z in ((-.04, -.09), (.04, .1)):
    barrow.blob((x, .5, z), (.1, .045, .045), SQUASH, sides=10, rings=4, lumps=.02)
sheaf = Vector((-.17, .4, .02))
lean = Matrix.Rotation(.45, 3, "Z")
for k in range(11):
    a = tau * k / 11
    r = .01 + .012 * pick.random()
    foot = sheaf + lean @ Vector((cos(a) * r, 0, sin(a) * r))
    head = sheaf + lean @ Vector((cos(a) * r * 1.8, .34 + pick.uniform(-.02, .02), sin(a) * r * 1.8))
    barrow.tube([foot, head], [.004, .004], lit(WHEAT, pick.uniform(.9, 1.08)), sides=3, flat=Vector((0, 0, 1)))
    barrow.blob(head + lean @ Vector((0, .03, 0)), (.012, .032, .012), lit(EAR, pick.uniform(.9, 1.1)), sides=5, rings=2, lumps=.05)
barrow.tube([sheaf + lean @ Vector((0, .11, 0)), sheaf + lean @ Vector((0, .13, 0))], [.026, .026], rgb(0xb8453a), sides=8, flat=Vector((0, 0, 1)))

barrow.export()
