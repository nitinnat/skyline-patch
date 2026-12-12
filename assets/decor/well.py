from math import cos, pi, sin, tan, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb

# A stone well: courses of dressed stones round a dark shaft with water deep at the bottom, a coping on top, a timber
# frame carrying a windlass wound with rope and a bucket hanging from it, under a little shingled roof whose gable faces
# the front.
STONES = [rgb(c) for c in (0xa9a49a, 0x9a958b, 0xb6b0a4, 0x8e897f)]
MORTAR = rgb(0x5a554d)
MOSS = rgb(0x6b7d45)
WATER = rgb(0x24485e)
TIMBER = rgb(0x8e6240)
DARK = rgb(0x5e3f26)
ROPE = rgb(0xb59a6a)
SHINGLES = [rgb(c) for c in (0xb8553e, 0xa84b36, 0xc2654a, 0x9e4a38)]
OUT, IN = .42, .3
RIDGE, RUN, PITCH, LENGTH = Vector((0, 1.8, -.34)), .5, .72, .68

well = Piece(308)
pick = well.random


def stone(a0, a1, y0, y1, color, out=OUT, inside=IN):
    reach = out + pick.uniform(-.006, .01)
    angles = (a0, (a0 + a1) / 2, a1)
    rings = [(inside, y0), (inside, y1), (reach - .012, y1), (reach, y1 - .014), (reach, y0 + .01)]
    vertices, colors, faces = [], [], []
    for j, (r, y) in enumerate(rings):
        for i, a in enumerate(angles):
            swell = .006 if i == 1 and j in (3, 4) else 0
            vertices.append(Vector(((r + swell) * cos(a), y, (r + swell) * sin(a))))
            shade = (.62, .95, 1.08, 1, .8)[j]
            tone = lit(color, shade * pick.uniform(.95, 1.05))
            if y0 < .12 and j == 4 or pick.random() < .08:
                tone = mix(tone, MOSS, .45)
            colors.append(tone)
            if j and i:
                faces.append((j * 3 + i - 1, j * 3 + i, (j - 1) * 3 + i, (j - 1) * 3 + i - 1))
    well.surface(vertices, faces, colors, smooth=True)


well.band([(OUT - .015, 0, MORTAR), (OUT - .015, .5, MORTAR)], (0, 0, 0), sides=16)
well.band([(IN + .004, .5, MORTAR), (IN + .004, .22, lit(MORTAR, .4))], (0, 0, 0), sides=16)
well.lathe([(IN + .005, .22, lit(WATER, .9)), (.15, .22, lit(WATER, .6)), (.001, .22, lit(WATER, .4))], (0, 0, 0), sides=16)
for course, (y0, y1) in enumerate(((0, .17), (.175, .335), (.34, .5))):
    count = 11
    shift = pick.uniform(0, tau) + (course % 2) * pi / count
    for k in range(count):
        a0 = shift + tau * k / count + .012
        a1 = shift + tau * (k + 1) / count - .012 + pick.uniform(-.02, .02)
        stone(a0, a1, y0, y1 - pick.uniform(0, .01), pick.choice(STONES))
for k in range(9):
    a0 = tau * k / 9 + .01
    stone(a0, a0 + tau / 9 - .02, .505, .58, lit(pick.choice(STONES), 1.08), OUT + .02, IN - .02)

# The posts stand in the stonework and run up to the roof, their tops cut to its pitch.
for x in (-.36, .36):
    tops = [RIDGE.y - abs(x + dx) * tan(PITCH) - .008 for dx in (-.04, .04)]
    well.slab([(-.04, .18), (.04, .18), (.04, tops[1]), (-.04, tops[0])], .08, (x, 0, 0), TIMBER, bevel=.014, shade=(.75, 1.05))
well.tube([(-.44, 1.22, 0), (.44, 1.22, 0)], [.03, .03], DARK, sides=8, flat=Vector((0, 0, 1)))
well.tube([(.44, 1.22, 0), (.5, 1.22, 0), (.5, 1.1, .02), (.5, 1.1, .1)], [.016] * 4, IRON, sides=5, flat=Vector((0, 0, 1)))
well.tube([(.5, 1.1, .1), (.56, 1.1, .1)], [.02, .02], DARK, sides=6, flat=Vector((0, 0, 1)))
coil = [Vector((-.12 + .24 * t / 30, 1.22 + .042 * sin(t * tau / 8), .042 * cos(t * tau / 8))) for t in range(31)]
well.tube(coil, [.012] * len(coil), ROPE, sides=4, flat=Vector((0, 0, 1)))
well.tube([(.12, 1.18, .03), (.1, 1.05, .03), (.06, .98, .02)], [.011] * 3, ROPE, sides=4, flat=Vector((0, 0, 1)))

bucket = Vector((.06, .78, .02))
well.lathe([(.07, 0, lit(TIMBER, .7)), (.072, .01, TIMBER), (.09, .15, lit(TIMBER, 1.1)), (.082, .15, lit(DARK, .6)),
            (.066, .02, lit(DARK, .5))], bucket, sides=10, smooth=False)
for y in (.035, .12):
    r = .072 + .018 * y / .15
    well.band([(r + .004, y - .012, IRON), (r + .004, y + .012, lit(IRON, 1.2))], bucket, sides=10, smooth=False)
well.tube([bucket + Vector((-.088, .14, 0)), bucket + Vector((-.06, .2, 0)), bucket + Vector((0, .21, 0)), bucket + Vector((.06, .2, 0)),
           bucket + Vector((.088, .14, 0))], [.006] * 5, IRON, sides=4, flat=Vector((0, 0, 1)))

# The roof: a ridge running front to back and two shingled slopes falling to the sides, so the camera looks into its
# gable. The gable boards and the barge boards along its rakes stand upright, and snow lying on the slopes leaves them
# bare, so the roof keeps its pitch under snow.
rise, reach = RUN * tan(PITCH), RUN + .05
for side in (1, -1):
    down = Vector((side * cos(PITCH), -sin(PITCH), 0))
    well.shingles(RIDGE, (0, 0, 1), down, LENGTH, RUN / cos(PITCH) + .03, SHINGLES, .16, .12, .012, butts=True)
for end, face in ((RIDGE.z + .03, -1), (RIDGE.z + LENGTH - .03, 1)):
    well.slab([(-RUN + .06, 0), (RUN - .06, 0), (0, (RUN - .06) * tan(PITCH))], .02, (0, RIDGE.y - rise + .04, end), TIMBER, shade=(.62, .95))
    for side in (1, -1):
        well.beam((0, RIDGE.y + .01, end + face * .02), (side * reach, RIDGE.y + .01 - reach * tan(PITCH), end + face * .02), (.07, .03), DARK,
                  wobble=.006)
well.board((.04, .06, LENGTH + .05), RIDGE + Vector((0, .03, LENGTH / 2)), lit(DARK, 1.1), bevel=.012, wobble=.004)

well.export()
