from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# The First Fruits landmark: a cairn of flat field stones stacked to a point on a ring of cobbles, moss in the joints
# low down, and a willow basket of the season's first fruit set against its foot.
STONES = [rgb(c) for c in (0xa8a194, 0x9b9488, 0xb7b0a2, 0x8f897d, 0xc1b9a8)]
MOSS = rgb(0x6f8446)
WILLOW = (rgb(0x9a7244), rgb(0xc29a62))
FRUIT = [rgb(c) for c in (0xc4392b, 0xd9562e, 0xe8a531, 0xb8302a)]
LEAF = (rgb(0x3f6b35), rgb(0x6f9a48))

cairn = Piece(57501)
pick = cairn.random

for k in range(9):
    a = tau * k / 9 + pick.uniform(-.15, .15)
    r = pick.uniform(.3, .36)
    cairn.blob((r * cos(a), .025, r * sin(a)), (pick.uniform(.06, .08), .035, pick.uniform(.05, .07)),
               mix(pick.choice(STONES), MOSS, pick.uniform(0, .35)), sides=7, rings=3, lumps=.12)

# The stack: each stone flatter and smaller than the one under it, a little off the middle and turned its own way, so
# the pile reads as hand-built rather than turned.
y, lean = 0, Vector((0, 0, 0))
for k, (wide, tall) in enumerate(((.3, .1), (.26, .095), (.23, .09), (.2, .085), (.16, .08), (.13, .075), (.1, .07), (.065, .06))):
    lean += Vector((pick.uniform(-.018, .018), 0, pick.uniform(-.018, .018)))
    color = pick.choice(STONES)
    if k < 3:
        color = mix(color, MOSS, pick.uniform(.08, .3))
    cairn.blob(lean + Vector((0, y + tall / 2, 0)), (wide * pick.uniform(.95, 1.08), tall / 2, wide * pick.uniform(.8, .95)),
               lit(color, pick.uniform(.94, 1.06)), sides=9, rings=4, lumps=.07)
    y += tall * .82

# The basket: woven bands of willow round a flared bowl, a rim of twisted rods and a hoop handle, heaped with fruit.
basket = Vector((.2, 0, .26))
rings = [(.075, 0), (.09, .025), (.105, .05), (.115, .075), (.12, .09)]
for k, ((r0, y0), (r1, y1)) in enumerate(zip(rings, rings[1:])):
    cairn.band([(r0, y0, lit(WILLOW[k % 2], .9)), (r1, y1, lit(WILLOW[(k + 1) % 2], 1.05))], basket, sides=12, smooth=False, phase=.5 * (k % 2))
cairn.lathe([(.075, 0, lit(WILLOW[0], .6)), (.0, .002, lit(WILLOW[0], .6))], basket, sides=12)
rim = [basket + Vector((.122 * cos(tau * i / 16), .092 + .006 * sin(3 * i), .122 * sin(tau * i / 16))) for i in range(17)]
cairn.tube(rim, [.009] * len(rim), WILLOW[1], sides=5)
handle = [basket + Vector((.12 * cos(t), .09 + .12 * sin(t), 0)) for t in (0, .5, 1.05, 1.57, 2.09, 2.64, 3.14)]
cairn.tube(handle, [.007] * len(handle), WILLOW[0], sides=5, flat=Vector((0, 0, 1)))
for k in range(7):
    a = tau * k / 7 + .4
    r = .055 if k else 0
    at = basket + Vector((r * cos(a), .1 + (.035 if not k else 0), r * sin(a)))
    fruit = pick.choice(FRUIT)
    cairn.blob(at, (.034, .032, .034), fruit, sides=8, rings=4, lumps=.03)
    cairn.tube([at + Vector((0, .028, 0)), at + Vector((.006, .045, .003))], [.004, .003], rgb(0x5a4026), sides=4)
for k in range(3):
    a = tau * k / 3 + .2
    cairn.leaf(basket + Vector((.04 * cos(a), .14, .04 * sin(a))), Vector((cos(a), .5, sin(a))), .05, *LEAF, spokes=4, rings=1,
               width=.6, droop=.15)

cairn.export()
