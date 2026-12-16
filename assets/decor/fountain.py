from math import cos, pi, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# A tiered stone fountain: a wide basin on a moulded plinth with a rolled rim, a turned column carrying a shallow bowl,
# and over it a small cup with a finial whose water bubbles up and runs over the cup's lip into the bowl, and over the
# bowl's into the basin. Moss gathers at the foot and on the shady rim, and two lily pads float in the basin. The still
# water and the falling sheets are the `Water` the game draws as water.
STONE = rgb(0xb0a896)
SHADE = rgb(0x948c7b)
MOSS = rgb(0x6b7d45)
WATER = rgb(0x5f8f8a)
FALL = rgb(0x9cc2c0)
PADS = (rgb(0x4b7a3a), rgb(0x5a8a44))
SIDES = 32

fountain = Piece(359)
pick = fountain.random


def turned(profile, sides, **look):
    fountain.lathe([(r, y, lit(STONE, k)) for r, y, k in profile], (0, 0, 0), sides=sides, **look)


def still(radius, y, sides):
    rim = [Vector((radius * cos(tau * i / sides), y, radius * sin(tau * i / sides))) for i in range(sides)]
    fountain.surface([Vector((0, y, 0))] + rim, [(0, 1 + (i + 1) % sides, 1 + i) for i in range(sides)], [WATER] + [lit(WATER, 1.08)] * sides,
                     "Water", weather=False)


turned([(.93, 0, .62), (.95, .03, .8), (.91, .08, .9), (.9, .28, 1), (.92, .3, .9), (.95, .34, 1.05), (.95, .4, 1.1), (.91, .43, 1.14),
        (.82, .43, 1.06), (.79, .4, .86), (.78, .14, .6), (.6, .12, .55), (.001, .12, .55)], SIDES, smooth=False)
for k in range(SIDES):
    a = tau * (k + .5) / SIDES
    if pick.random() < .3 or 1.2 < a < 2.6:
        at = Vector((.93 * cos(a), .43, .93 * sin(a)))
        out = Vector((cos(a), 0, sin(a)))
        side = Vector((-sin(a), 0, cos(a))) * pick.uniform(.06, .12)
        fountain.face([at - side, at + out * .025 + Vector((0, -pick.uniform(.06, .14), 0)), at + side][::-1], [mix(STONE, MOSS, .65)] * 3,
                      weather=False)
still(.785, .35, SIDES)

turned([(.2, .12, .8), (.19, .2, .95), (.13, .26, 1), (.1, .42, 1.05), (.12, .56, 1.1), (.09, .7, 1), (.11, .78, 1.08), (.16, .84, 1.12),
        (.001, .84, 1)], 16)
turned([(.14, .83, .78), (.3, .88, .86), (.4, .95, .96), (.44, 1, 1.05), (.44, 1.02, 1.12), (.42, 1.03, 1.1), (.39, 1, .9), (.3, .96, .7),
        (.001, .95, .7)], 28)
still(.39, .99, 28)
turned([(.08, .95, .9), (.06, 1.05, 1), (.045, 1.16, 1.06), (.06, 1.24, 1.08), (.09, 1.28, 1.12), (.001, 1.28, 1)], 12)
turned([(.1, 1.27, .82), (.18, 1.33, .94), (.21, 1.37, 1.08), (.2, 1.39, 1.12), (.18, 1.37, .95), (.001, 1.36, .8)], 20)
still(.18, 1.365, 20)
turned([(.04, 1.33, .95), (.03, 1.4, 1.05), (.045, 1.45, 1.12), (.02, 1.5, 1.1), (.001, 1.52, 1.15)], 8)


# Water spilling over a lip at radius `r0` and height `y0` and falling, curving out, to `r1` at `y1`, in thin strands.
def spill(count, r0, y0, r1, y1, width):
    for k in range(count):
        a = tau * (k + pick.uniform(.1, .9)) / count
        out = Vector((cos(a), 0, sin(a)))
        path = [out * (r0 + (r1 - r0) * t ** .6) + Vector((0, y0 + (y1 - y0) * t * t, 0)) for t in (0, .35, .7, 1)]
        fountain.tube(path, [width, width * .8, width * .7, width * .9], FALL, sides=3, part="Water", spread=0, flat=Vector((-sin(a), 0, cos(a))))


spill(18, .205, 1.38, .26, .99, .008)
spill(32, .44, 1.015, .53, .355, .009)
fountain.blob((0, 1.51, 0), (.03, .012, .03), FALL, sides=6, rings=2, lumps=0, part="Water")

for x, z, r, turn in ((-.55, .32, .1, .6), (.5, -.45, .085, 2.4)):
    centre = Vector((x, .356, z))
    outline = [centre + Vector((cos(turn + .3 + (tau - .6) * k / 9) * r, .003, sin(turn + .3 + (tau - .6) * k / 9) * r)) for k in range(10)]
    color = pick.choice(PADS)
    fountain.surface([centre] + outline, [(0, k + 2, k + 1) for k in range(9)], [lit(color, 1.1)] + [lit(color, pick.uniform(.8, .95)) for _ in outline],
                     smooth=True, weather=False)
for a in (pi * .55, pi * .8, pi * 1.7):
    at = Vector((.94 * cos(a), .03, .94 * sin(a)))
    fountain.blob(at, (.08, .035, .06), mix(SHADE, MOSS, .7), sides=6, rings=2, lumps=.25)

fountain.export()
