from math import pi

from mathutils import Vector

from kit import CREAM, DUSK, FLOOR, LINEN, MUSTARD, OAK, Piece, lit, rgb, spun

# An oak daybed two tiles long against the wall: turned corner posts with round finials, ends and a long back of
# spindles between top and bottom rails, a linen mattress piped round its edges on a deep side rail, two cushions
# leant on the back, a mustard bolster against one end and a plum blanket folded over the other end.
bed = Piece(650_7)
W, D = 1.9, .8
SEAT = .42
TOP = .88
PLUM = rgb(0x7a5a64)
x_end, z_back = W / 2 - .04, -D / 2 + .04
z_front = D / 2 - .04


def post(x, z, tall):
    bed.turned([(.028, FLOOR - .004), (.034, FLOOR + .03), (.03, .12), (.038, .16), (.034, .2), (.034, tall - .1), (.04, tall - .07),
                (.032, tall - .04), (.036, tall - .02)], x, z, OAK, sides=12)
    bed.lathe([(.02, 0, OAK), (.04, .025, lit(OAK, 1.08)), (.036, .05, OAK), (.012, .07, lit(OAK, 1.12)), (.002, .075, OAK)], (x, tall - .02, z),
              sides=12)


def spindles(a, b, count, low, high):
    for k in range(count):
        p = a.lerp(b, (k + .5) / count)
        bed.spindle((p.x, low, p.z), (p.x, high, p.z), [(0, .012), (.15, .017), (.3, .012), (.7, .012), (.85, .017), (1, .012)], OAK)


for x in (-x_end, x_end):
    post(x, z_back, TOP)
    post(x, z_front, TOP - .12)
    for y in (SEAT - .1, TOP - .14):
        bed.box((.05, .05, D - .1), (x, y, 0), lit(OAK, 1.03), bevel=.012)
    spindles(Vector((x, 0, z_back)), Vector((x, 0, z_front)), 5, SEAT - .075, TOP - .165)
for y, h in ((SEAT - .1, .05), (TOP - .03, .06)):
    bed.box((W - .1, h, .05), (0, y, z_back), lit(OAK, 1.03), bevel=.012)
spindles(Vector((-x_end, 0, z_back)), Vector((x_end, 0, z_back)), 13, SEAT - .075, TOP - .06)
bed.box((W - .1, .12, .045), (0, SEAT - .14, z_front), OAK, bevel=.012, shade=(.86, 1.04))
bed.box((W - .1, .02, D - .1), (0, SEAT - .12, 0), lit(OAK, .8), bevel=.004)

mattress = (W - .12, .14, D - .12)
bed.cushion(mattress, (0, SEAT, 0), LINEN, round=.05, puff=.012)
for y in (SEAT + .066, SEAT - .066):
    bed.seam(mattress, (0, 0, 0), y, LINEN, inset=.004)
for k in range(6):
    bed.nail((-.7 + k * .28, SEAT + .072, .04), (0, 1, 0), .008, lit(LINEN, .75))

lean = spun(-.28, "X")
for x, color in ((-.45, DUSK), (.15, CREAM)):
    bed.cushion((.5, .14, .4), (x, SEAT + .25, z_back + .12), color, lean @ spun(pi / 2, "X"), round=.06, puff=.04)
    bed.nail(Vector((x, SEAT + .25, z_back + .12)) + lean.to_3x3() @ Vector((0, 0, .075)), lean.to_3x3() @ Vector((0, 0, 1)), .012, lit(color, .7))

bolster = Vector((-x_end + .14, SEAT + .16, .02))
bed.tube([bolster + Vector((0, 0, z)) for z in (-.3, -.28, .28, .3)], [.07, .09, .09, .07], MUSTARD, sides=16, flat=Vector((1, 0, 0)))
for z in (-.3, .3):
    bed.disc(bolster + Vector((0, 0, z * 1.01)), (0, 0, z), .06, lit(MUSTARD, .85), sides=14)
    bed.roundel([(.016, 0, lit(MUSTARD, .8)), (.02, .01, lit(MUSTARD, 1.1)), (.008, .02, MUSTARD)], bolster + Vector((0, 0, z * 1.02)),
                sides=10, spin=spun(0 if z > 0 else pi))

throw = Vector((.62, SEAT + .07, .0))
for k in range(4):
    bed.cushion((.44, .025, .66), throw + Vector((0, .02 + k * .024, .0)), lit(PLUM, .94 + .05 * k), spun(.06 * (k % 2)), round=.012, puff=.003)
fold = [Vector((x, SEAT + .07 + .02 + 3 * .024 + y, 0)) for x, y in ((.84, 0), (.88, -.02), (.9, -.08), (.9, -.15))]
bed.throw([Vector((p.x, p.y)) for p in fold], Vector((.86, SEAT + .1)), -.33, .33, lit(PLUM, 1.02), cols=8)

bed.export()
