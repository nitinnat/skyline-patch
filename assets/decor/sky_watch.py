from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, rgb

# A wool blanket spread for watching the night sky, an indigo check with a cream border, a pillow at its head, a rust
# throw folded at its foot, a flask and its cup and a star atlas left open; beside it a small brass telescope on an ash
# tripod, aimed up at the northern sky.
WOOL = [rgb(c) for c in (0x2d3a63, 0x3a4b7c, 0x26304f)]
BORDER = rgb(0xe8dcc0)
PILLOW = rgb(0xe9e1cf)
THROW = rgb(0xb2593a)
FLASK = rgb(0x3f6b58)
STEEL = rgb(0xb8bcc0)
ASH = rgb(0xc49a68)
BRASS = rgb(0xc8a04a)
TUBE = rgb(0x24324f)
IRON = rgb(0x2f3236)
COVER = rgb(0x1f2a44)
PAGES = rgb(0xf1e8d2)
ACROSS, DEEP, CELL = 11, 7, .13
LEFT = -.98

watch = Piece(620)
pick = watch.random


def ground(x, z):
    return .006 + .005 * sin(x * 9 + z * 6) * sin(z * 12 - x * 4) + .004 * sin(x * 5.3 - z * 8)


# The blanket, each square its own face so the check stays crisp, the outer ring of squares the border.
for i in range(ACROSS):
    for j in range(DEEP):
        x0, z0 = LEFT + i * CELL, (j - DEEP / 2) * CELL
        corners = [Vector((x, 0, z)) for x, z in ((x0, z0), (x0, z0 + CELL), (x0 + CELL, z0 + CELL), (x0 + CELL, z0))]
        for c in corners:
            c.y = ground(c.x, c.z)
        edge = i in (0, ACROSS - 1) or j in (0, DEEP - 1)
        tone = lit(BORDER if edge else WOOL[(i % 2) + (j % 2)], pick.uniform(.96, 1.04))
        watch.face(corners, [lit(tone, .95 + .1 * c.y / .015) for c in corners], weather=False)

# A plump pillow at the head, dented where a head lay, and a throw folded twice at the foot.
watch.blob(Vector((-.8, .05, 0)), (.13, .05, .2), PILLOW, sides=10, rings=4, lumps=.04)
watch.box((.04, .012, .24), Vector((-.8, .098, 0)), lit(PILLOW, .9), bevel=.005, weather=False)
fold = Matrix.Rotation(-.12, 4, "Y")
for k, lift in enumerate((.022, .05)):
    watch.box((.3 - .02 * k, .028, .36 - .03 * k), Vector((.22, .012 + lift - .01, .05)), lit(THROW, 1 + .06 * k), fold, bevel=.012,
              shade=(.85, 1.08), weather=False)
for z in (-.11, 0, .11):
    watch.box((.27, .006, .012), Vector((.22, .074, .05 + z)), lit(THROW, .78), fold, weather=False)

# A flask with a steel cap, and its cup filled and set down beside it.
flask = Vector((-.36, .012, -.27))
watch.lathe([(.035, 0, lit(FLASK, .8)), (.038, .02, FLASK), (.038, .17, lit(FLASK, 1.06)), (.03, .19, FLASK), (.028, .2, STEEL),
             (.03, .21, lit(STEEL, 1.1)), (.03, .24, STEEL), (.001, .245, lit(STEEL, 1.15))], flask, sides=12, weather=False)
cup = Vector((-.25, .012, -.22))
watch.lathe([(.026, 0, lit(STEEL, .8)), (.032, .045, STEEL), (.028, .046, lit(STEEL, .9)), (.028, .036, rgb(0x6a4a32)),
             (.001, .036, rgb(0x6a4a32))], cup, sides=10, weather=False)

# The star atlas open face up, a dark cover under pale pages with a chart drawn on each.
atlas = Vector((-.45, .014, .2))
turn = Matrix.Rotation(.35, 4, "Y")
for side in (-1, 1):
    tilt = turn @ Matrix.Rotation(side * .08, 4, "Z")
    watch.box((.15, .008, .2), atlas + turn @ Vector((side * .076, .002, 0)), COVER, tilt, bevel=.003, weather=False)
    watch.box((.138, .012, .186), atlas + turn @ Vector((side * .07, .01, 0)), PAGES, tilt, weather=False)
    centre = atlas + turn @ Vector((side * .07, .0175, 0))
    watch.lathe([(.05, 0, rgb(0x2b3658)), (.001, .0005, rgb(0x2b3658))], centre, sides=16, smooth=False, weather=False)
    for k in range(6):
        a = tau * k / 6 + pick.uniform(-.4, .4)
        r = pick.uniform(.01, .038)
        star = centre + Vector((r * cos(a), .001, r * sin(a)))
        watch.lathe([(.004, 0, rgb(0xf4e7b0)), (.001, .0005, rgb(0xf4e7b0))], star, sides=4, smooth=False, weather=False)

# The tripod: three ash legs splayed from a brass head, braced by a spreader with a tray, each leg on a rubber foot.
head = Vector((.68, .62, -.08))
feet = [head + Vector((.26 * cos(a), 0, .26 * sin(a))) for a in (pi / 2 + tau * k / 3 for k in range(3))]
for foot in feet:
    foot.y = .015
    watch.beam(head + (foot - head) * .06, foot, (.03, .022), ASH, bevel=.006)
    watch.lathe([(.022, 0, IRON), (.02, .02, IRON), (.001, .022, IRON)], foot - Vector((0, .015, 0)), sides=6, smooth=False, weather=False)
brace = Vector((.68, .26, -.08))
watch.lathe([(.075, 0, lit(ASH, .9)), (.075, .014, ASH), (.068, .016, lit(ASH, .8)), (.001, .016, lit(ASH, .8))], brace, sides=12, weather=False)
for foot in feet:
    reach = head + (foot - head) * ((head.y - brace.y - .008) / (head.y - foot.y))
    watch.tube([brace + Vector((0, .008, 0)), reach], [.008, .008], STEEL, sides=5)
watch.lathe([(.04, 0, IRON), (.05, .02, BRASS), (.05, .05, lit(BRASS, 1.1)), (.035, .07, BRASS), (.035, .1, IRON),
             (.001, .1, IRON)], head - Vector((0, .04, 0)), sides=10, weather=False)

# The telescope on its cradle, tipped up 40 degrees and aimed north: a deep blue tube banded in brass, its dew shield
# open to the sky, the focuser and eyepiece low at the back and a little finder riding on top.
cradle = head + Vector((0, .075, 0))
aim = Vector((0, sin(pi * 40 / 180), -cos(pi * 40 / 180)))
side = Vector((1, 0, 0))
back, front = cradle - aim * .24, cradle + aim * .32
watch.tube([back, back + aim * .02, front - aim * .1, front], [.043, .046, .046, .046], TUBE, sides=14, flat=side)
watch.tube([front - aim * .1, front + aim * .06], [.052, .052], lit(TUBE, 1.1), sides=14, flat=side)
for t in (.04, .5):
    at = back + (front - back) * t
    watch.tube([at - aim * .012, at + aim * .012], [.05, .05], BRASS, sides=14, flat=side)
watch.tube([front + aim * .057, front + aim * .061], [.054, .054], BRASS, sides=14, flat=side)
watch.tube([back - aim * .05, back], [.022, .022], BRASS, sides=10, flat=side)
eyepiece = back - aim * .05
watch.tube([eyepiece, eyepiece + Vector((0, .02, .03)), eyepiece + Vector((0, .06, .05))], [.016, .016, .016], IRON, sides=8, flat=side)
up = side.cross(aim).normalized()
finder = cradle + up * .075
watch.tube([finder - aim * .12, finder + aim * .07], [.012, .014], BRASS, sides=8, flat=side)
for t in (-.07, .03):
    watch.beam(cradle + aim * t + up * .044, finder + aim * t - up * .008, (.008, .008), IRON, bevel=.002)
watch.box((.05, .03, .14), cradle - up * .01, IRON, Matrix.Rotation(pi * 40 / 180, 4, "X"), bevel=.006, weather=False)

watch.export()
