from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb

# A stone well: courses of dressed stones round a dark shaft with water at the bottom, a coping on top, a timber frame
# carrying a windlass wound with rope and a bucket hanging from it, under a little shingled roof.
STONES = [rgb(c) for c in (0xa9a49a, 0x9a958b, 0xb6b0a4, 0x8e897f)]
MORTAR = rgb(0x5a554d)
MOSS = rgb(0x6b7d45)
WATER = rgb(0x24485e)
TIMBER = rgb(0x8e6240)
DARK = rgb(0x5e3f26)
ROPE = rgb(0xb59a6a)
SHINGLES = [rgb(c) for c in (0xb8553e, 0xa84b36, 0xc2654a, 0x9e4a38)]
OUT, IN = .42, .3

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
well.band([(IN + .004, .5, MORTAR), (IN + .004, .3, lit(MORTAR, .5))], (0, 0, 0), sides=16)
well.lathe([(IN + .005, .3, WATER), (.001, .3, lit(WATER, 1.3))], (0, 0, 0), sides=16)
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

for x in (-.36, .36):
    well.board((.08, 1.38, .08), (x, .87, 0), TIMBER, bevel=.014, skip=("-y",), wobble=.01, shade=(.75, 1.05))
    well.beam((x, 1.3, -.02), (x * .55, 1.55, -.02), (.05, .04), lit(TIMBER, .9))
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

# The roof: two shingled slopes under a ridge board, with barge boards on both gables.
RIDGE, RUN, PITCH, LENGTH = Vector((-.52, 1.78, 0)), .34, .78, 1.04
slope = RUN / cos(PITCH)
for side in (1, -1):
    down = Vector((0, -sin(PITCH), side * cos(PITCH)))
    well.shingles(RIDGE, (1, 0, 0), down, LENGTH, slope + .03, SHINGLES, .16, .12, .012, butts=True)
    spin = Matrix.Rotation(side * PITCH, 4, "X")
    for x in (RIDGE.x - .01, RIDGE.x + LENGTH + .01):
        well.box((.03, .022, slope + .04), Vector((x, RIDGE.y + .006, 0)) + down * (slope / 2), DARK, spin, bevel=.006)
well.board((LENGTH + .04, .045, .07), RIDGE + Vector((LENGTH / 2, .03, 0)), lit(DARK, 1.1), bevel=.012, wobble=.004)

well.export()
