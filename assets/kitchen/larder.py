from math import cos, sin, tau

from mathutils import Vector

from kit import BRASS, CREAM, FLOOR, LINEN, OAK, OATMEAL, Piece, lit, rgb, spun

# A painted larder cupboard standing against the wall in the kitchen's corner: a plinth, a carcass of duck-egg boards
# under a stepped oak cornice, and two tall panelled doors standing open on brass hinges, the right swung wide and the
# left half open. Inside, on three pale shelves over a slatted floor, the cottage's stores: a crate of potatoes and a
# basket of onions below, baskets of lemons and tomatoes, a row of lidded jars and a stoneware crock, and bunches of
# herbs hung to dry under the top shelf.
larder = Piece(579)
PAINT, INSIDE = rgb(0x7f9aa0), rgb(0xe9e0cc)
W, DEEP, TALL = .86, .54, 2.02
BACK = -.48
FRONT = BACK + DEEP
SIDE = .035
SHELVES = (.62, 1.1, 1.56)
DOOR = W / 2 - SIDE

larder.box((W - .06, .1, DEEP - .06), (0, FLOOR + .05, BACK + DEEP / 2 - .02), lit(PAINT, .62), bevel=.008)
for side in (-1, 1):
    larder.box((SIDE, TALL - FLOOR, DEEP), (side * (W / 2 - SIDE / 2), (TALL + FLOOR) / 2, BACK + DEEP / 2), PAINT, bevel=.008,
               shade=(.86, 1.04))
BOARDS = 6
for k in range(BOARDS):
    wide = (W - 2 * SIDE) / BOARDS
    larder.box((wide - .004, TALL - FLOOR - .02, .016), (-W / 2 + SIDE + (k + .5) * wide, (TALL + FLOOR) / 2, BACK + .008),
               lit(INSIDE, .82 + .05 * ((k * 5) % 3)), bevel=.003, spread=.03, skip=("-z",))
for k in range(5):
    larder.box(((W - 2 * SIDE) / 5 - .006, .02, DEEP - .04), (-W / 2 + SIDE + (k + .5) * (W - 2 * SIDE) / 5, .16, BACK + DEEP / 2),
               lit(OAK, .9 + .04 * (k % 2)), bevel=.004, spread=.03)
for y in SHELVES:
    larder.box((W - 2 * SIDE, .026, DEEP - .05), (0, y - .013, BACK + DEEP / 2 - .015), INSIDE, bevel=.006, shade=(.85, 1.05))
    larder.box((W - 2 * SIDE, .04, .018), (0, y - .02, FRONT - .05), lit(INSIDE, .94), bevel=.005)
larder.box((W, .06, DEEP), (0, TALL - .03, BACK + DEEP / 2), PAINT, bevel=.01)
for k, (out, tall) in enumerate(((.02, .04), (.045, .035), (.07, .03))):
    larder.box((W + 2 * out, tall, DEEP + out), (0, TALL + .02 + .035 * k, BACK + (DEEP + out) / 2), lit(OAK, .94 + .05 * k), bevel=.008)


# A tall door `DOOR` wide hung on the cupboard's `side` edge and swung open by `angle`: a panelled slab with a brass
# turn-button at its free edge, and its two hinges.
def door(side, angle):
    hinge = Vector((side * (W / 2 - .01), 0, FRONT + .012))
    spin = spun(-side * angle)
    across = spin.to_3x3() @ Vector((-side, 0, 0))
    out = spin.to_3x3() @ Vector((0, 0, 1))
    tall, foot = TALL - .25, .19
    middle = hinge + across * DOOR / 2 + Vector((0, foot + tall / 2, 0))
    larder.box((DOOR, tall, .024), middle, PAINT, spin, bevel=.006, shade=(.9, 1.03))
    for y, h in ((foot + .1, tall * .46 - .14), (foot + tall * .5 + .04, tall * .5 - .14)):
        panel = hinge + across * DOOR / 2 + Vector((0, y + h / 2, 0)) + out * .014
        larder.box((DOOR - .12, h, .008), panel, lit(PAINT, 1.06), spin, bevel=.012)
        larder.box((DOOR - .16, h - .04, .006), panel + out * .006, lit(PAINT, .96), spin, bevel=.004)
    larder.box((DOOR - .02, tall - .02, .006), middle - out * .014, lit(INSIDE, .9), spin, spread=.02)
    knob = hinge + across * (DOOR - .05) + Vector((0, foot + tall * .5, 0)) + out * .012
    larder.tube([knob, knob + out * .03], [.008, .012], BRASS, sides=6, part="Gloss", flat=Vector((0, 1, 0)))
    for y in (foot + .14, foot + tall - .14):
        larder.box((.016, .07, .03), hinge + Vector((0, y, 0)), BRASS, part="Gloss")


door(-1, .9)
door(1, 1.4)

larder.crate((-.17, .17, BACK + .22), (.36, .22, .32), lit(OAK, .9))
for k in range(9):
    larder.blob((-.3 + (k % 3) * .12 + larder.random.uniform(-.02, .02), .37 + .02 * (k // 3 % 2), BACK + .12 + (k // 3) * .1),
                (.05, .035, .04), rgb(0xb9946a), sides=7, rings=3, lumps=.12)


def onions(x, y, z, w, d):
    for k in range(5):
        a = tau * k / 5
        at = Vector((x + w * .28 * cos(a), y + .02, z + d * .28 * sin(a)))
        larder.blob(at, (.042, .04, .042), rgb(0xb5733c), sides=8, rings=3, lumps=.04)
        larder.tube([at + Vector((0, .03, 0)), at + Vector((0, .07, 0))], [.008, .002], rgb(0x8a6a3a), sides=4,
                    flat=Vector((1, 0, 0)))


larder.basket((.2, .17, BACK + .24), (.26, .14, .24), OATMEAL, onions)


def fruit(color, radius):
    def fill(x, y, z, w, d):
        for k in range(7):
            a = tau * k / 6
            at = Vector((x, y + .03, z)) + (Vector((w * .26 * cos(a), 0, d * .26 * sin(a))) if k < 6 else Vector((0, radius * .9, 0)))
            larder.blob(at, (radius, radius * .92, radius), lit(color, larder.random.uniform(.92, 1.08)), sides=8, rings=3, lumps=.04,
                        part="Gloss")
    return fill


larder.basket((-.18, SHELVES[0], BACK + .24), (.3, .11, .26), lit(OATMEAL, .92), fruit(rgb(0xe8c232), .045))
larder.basket((.2, SHELVES[0], BACK + .24), (.26, .1, .24), LINEN, fruit(rgb(0xc8432c), .04))

for k, (fill, tall) in enumerate(((rgb(0xc65a2a), .17), (rgb(0x7d8f3c), .14), (rgb(0xd9a441), .19), (rgb(0x9c3a3a), .15))):
    x, glass = -.3 + k * .17, rgb(0xd7e0dc)
    larder.lathe([(.05, SHELVES[1], lit(glass, .8)), (.056, SHELVES[1] + .01, glass), (.056, SHELVES[1] + tall * .82, fill),
                  (.052, SHELVES[1] + tall, lit(glass, 1.08)), (.044, SHELVES[1] + tall + .008, glass)], (x, 0, BACK + .2), sides=12,
                 part="Gloss")
    larder.lathe([(.05, SHELVES[1] + tall + .004, CREAM), (.052, SHELVES[1] + tall + .03, lit(CREAM, 1.05)),
                  (.03, SHELVES[1] + tall + .036, CREAM)], (x, 0, BACK + .2), sides=12)
    larder.band([(.054, SHELVES[1] + tall - .004, lit(rgb(0xa65d43), .9)), (.054, SHELVES[1] + tall + .006, rgb(0xa65d43))],
                (x, 0, BACK + .2), sides=12)
crock = rgb(0xc9b48f)
larder.lathe([(.06, SHELVES[2], lit(crock, .8)), (.075, SHELVES[2] + .02, crock), (.08, SHELVES[2] + .16, lit(crock, 1.05)),
              (.07, SHELVES[2] + .19, crock), (.074, SHELVES[2] + .2, rgb(0x7a5a3c)), (.02, SHELVES[2] + .215, rgb(0x7a5a3c))],
             (-.24, 0, BACK + .22), sides=16, part="Gloss")
for k in range(3):
    larder.lathe([(.045, SHELVES[2] + k * .022, lit(CREAM, .9)), (.08, SHELVES[2] + .02 + k * .022, CREAM),
                  (.076, SHELVES[2] + .022 + k * .022, lit(CREAM, 1.05))], (.17, 0, BACK + .22), sides=14, part="Gloss")

for k, (green, at) in enumerate(((rgb(0x5d8a4a), -.22), (rgb(0x7c9a5a), -.02), (rgb(0x6f8550), .2))):
    top = Vector((at, SHELVES[2] - .03, BACK + .3))
    larder.tube([top, top - Vector((0, .05, 0))], [.004, .004], rgb(0xb8a27a), sides=4, flat=Vector((1, 0, 0)))
    tie = top - Vector((0, .06, 0))
    larder.box((.034, .014, .034), tie, rgb(0xc9a77a), spread=.02)
    for s in range(7):
        a = tau * s / 7 + k
        tip = tie - Vector((0, .2 + .03 * sin(3 * a), 0)) + Vector((.045 * cos(a), 0, .045 * sin(a)))
        larder.tube([tie, tie.lerp(tip, .5) + Vector((.01 * cos(a), 0, .01 * sin(a))), tip], [.004, .003, .002], lit(rgb(0x6b5a3a), 1.1),
                    sides=4, flat=Vector((1, 0, 0)))
        larder.blob(tie.lerp(tip, .62), (.026, .07, .026), lit(green, larder.random.uniform(.9, 1.1)), sides=6, rings=3, lumps=.2)

larder.export()
