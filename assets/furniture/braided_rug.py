from math import cos, pi, sin, tau

from mathutils import Vector

from kit import CREAM, DUSK, FLOOR, MUSTARD, OATMEAL, Piece, RUST, SAGE, lit

# A round braided rug two tiles across: one long three-strand braid coiled out from the middle, each round braided
# from two tones of its band's colour and one of the next band's, so the rug shades in rings from an oatmeal heart
# through rust, cream, sage and mustard to a dark rust border, its tail tucked under. It lies flat and casts no shadow.
rug = Piece(408_4)
BANDS = [OATMEAL, OATMEAL, RUST, RUST, CREAM, SAGE, SAGE, CREAM, MUSTARD, DUSK, CREAM, RUST, lit(RUST, .8)]
WIDE, TALL = .068, .02
STEP = .03
OUTER = .9
ACROSS = 4

turns = (OUTER - .04) / WIDE
points, colors, faces = [], [], []
theta, rows, length = 0., 0, 0.
while theta < turns * tau:
    fade = min(1, (turns * tau - theta) / 2.5)
    r = .04 + WIDE * theta / tau - WIDE * .4 * (1 - fade)
    along = Vector((cos(theta), 0, sin(theta)))
    band = BANDS[min(int(theta / tau), len(BANDS) - 1)]
    after = BANDS[min(int(theta / tau) + 1, len(BANDS) - 1)]
    strands = [band, lit(band, .86), lit(after, .95)]
    for i in range(ACROSS + 1):
        a = pi * i / ACROSS
        out = along * (WIDE / 2 * cos(a) * (.6 + .4 * fade))
        lift = TALL * sin(a) * (.5 + .5 * fade)
        points.append(Vector((0, FLOOR + .002 + lift, 0)) + along * r + out)
        strand = int((length / .036 + abs(cos(a)) * 1.2) % 3)
        colors.append(lit(strands[strand], .84 + .2 * sin(a) + .04 * sin(length * 40)))
    if rows:
        base = (rows - 1) * (ACROSS + 1)
        axis = (points[base] + points[base + ACROSS]) / 2
        for i in range(ACROSS):
            face = (base + i + 1, base + i, base + ACROSS + 1 + i, base + ACROSS + 2 + i)
            normal = (points[face[1]] - points[face[0]]).cross(points[face[3]] - points[face[0]])
            faces.append(face if normal.dot(sum((points[k] for k in face), Vector()) / 4 - axis) > 0 else face[::-1])
    rows += 1
    theta += STEP / r
    length += STEP
rug.surface(points, faces, colors, "Flat", smooth=True)
rug.disc((0, FLOOR + .003, 0), (0, 1, 0), .06, CREAM, sides=10, part="Flat")

rug.export()
