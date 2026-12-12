from math import cos, pi, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb, species

# A tall kitchen bed of corrugated galvanised steel, unlike the low cedar beds the garden grows its crops in: ribbed walls
# under a rolled rim, riveted angle at the corners, and dark soil planted with marigolds, two rows of carrots and
# rainbow chard, a pair of painted markers among them. The leaves and flowers stir in the wind.
ZINC = rgb(0xa9b1b5)
TRIM = rgb(0x8f989d)
RIVET = rgb(0x6c7378)
SOIL = rgb(0x3f2c20)
FOLIAGE = (rgb(0x355f2a), rgb(0x6f9a45))
MARIGOLD = [(rgb(0xd8641a), rgb(0xf59a2c)), (rgb(0xe0a018), rgb(0xf8cc3a))]
HEART = (rgb(0x8a3a10), rgb(0xc06018))
FROND = (rgb(0x3f7a2e), rgb(0x7aab4a))
CARROT = rgb(0xd9772e)
CHARD = (rgb(0x2f5a2a), rgb(0x4f8a3a))
STALKS = [rgb(c) for c in (0xc0392b, 0xe0a23a, 0xd0506a)]
STAKE = rgb(0xd8c49a)
SIGNS = [rgb(c) for c in (0xe8e0c8, 0xc8dcc0)]
HALF_X, HALF_Z, TALL = .91, .42, .42
EARTH = TALL - .03

bed = Piece(324)
pick = bed.random


# One corrugated wall seen from outside, from `a` to `b` along the ground, its ribs bulging `out`.
def wall(a, b, out):
    a, b, out = Vector(a), Vector(b), Vector(out)
    ribs = round((b - a).length / .045)
    vertices, colors = [], []
    for i in range(ribs + 1):
        t = i / ribs
        bulge = .007 * cos(tau * i / 2)
        tone = lit(ZINC, (1.08 if i % 2 == 0 else .82) * pick.uniform(.98, 1.02))
        for y in (0, TALL - .01):
            vertices.append(a.lerp(b, t) + out * bulge + Vector((0, y, 0)))
            colors.append(lit(tone, .85 + .2 * y / TALL))
    faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(ribs)]
    if (vertices[2] - vertices[0]).cross(vertices[1] - vertices[0]).dot(out) < 0:
        faces = [face[::-1] for face in faces]
    bed.surface(vertices, faces, colors, smooth=False)
    inside = [a + Vector((0, EARTH - .01, 0)) - out * .006, b + Vector((0, EARTH - .01, 0)) - out * .006, b + Vector((0, TALL, 0)) - out * .006,
              a + Vector((0, TALL, 0)) - out * .006]
    if (inside[1] - inside[0]).cross(inside[3] - inside[0]).dot(out) > 0:
        inside.reverse()
    bed.face(inside, [lit(ZINC, .7)] * 2 + [lit(ZINC, .85)] * 2)


corners = [Vector((-HALF_X, 0, -HALF_Z)), Vector((HALF_X, 0, -HALF_Z)), Vector((HALF_X, 0, HALF_Z)), Vector((-HALF_X, 0, HALF_Z))]
for k, corner in enumerate(corners):
    after = corners[(k + 1) % 4]
    out = (corner + after) / 2
    out = Vector((out.x / HALF_X if abs(out.x) > 1e-6 else 0, 0, out.z / HALF_Z if abs(out.z) > 1e-6 else 0))
    wall(corner, after, out)
    bed.tube([corner + Vector((0, TALL, 0)), after + Vector((0, TALL, 0))], [.014, .014], lit(ZINC, 1.12), sides=5,
             flat=Vector((0, 1, 0)))
    bed.box((.05, TALL + .012, .05), corner * 1.004 + Vector((0, (TALL + .012) / 2, 0)), TRIM, bevel=.006,
            skip=("-y",), shade=(.8, 1.05))
    for y in (.07, TALL - .07):
        bed.nail(corner + (after - corner).normalized() * .02 + Vector((0, y, 0)) + out * .027, out, .007, RIVET)

rows, cols = 4, 10
soil = [Vector((-HALF_X + .02 + i * (2 * HALF_X - .04) / cols, EARTH + .01 * sin(pi * i / cols * 3) * sin(pi * j / rows), -HALF_Z + .02 + j * (2 * HALF_Z - .04) / rows))
        for j in range(rows + 1) for i in range(cols + 1)]
bed.surface(soil, [(j * (cols + 1) + i, (j + 1) * (cols + 1) + i, (j + 1) * (cols + 1) + i + 1, j * (cols + 1) + i + 1) for j in range(rows) for i in range(cols)],
            [lit(SOIL, pick.uniform(.8, 1.2)) for _ in soil], smooth=True)

# Marigolds: clumps of deep, ferny leaves under orange and gold pompom heads on stems of their own heights.
for k, (x, z) in enumerate(((-.7, -.19), (-.7, .19), (-.42, -.19), (-.42, .19))):
    base = Vector((x, EARTH + .01, z))
    spin = pick.uniform(0, tau)
    for i in range(4):
        a = spin + tau * i / 4
        bed.leaf(base, Vector((cos(a), .7, sin(a))), pick.uniform(.11, .14), *FOLIAGE, part="Sway", outline=species.PALMATE, spokes=6, rings=1,
                 width=1.1, droop=.1)
    for i in range(4):
        a = spin + tau * (i + .5) / 4
        r = pick.uniform(.03, .07) if i else 0
        head = base + Vector((cos(a) * r, pick.uniform(.15, .22), sin(a) * r))
        bed.tube([base, head], [.004, .003], FOLIAGE[0], sides=4, part="Sway", flat=Vector((1, 0, 0)))
        bed.flower(head, Vector((cos(a) * r * 4, 1, sin(a) * r * 4)), .04, MARIGOLD[(k + i) % 2], HEART, part="Sway", petals=12, width=.5,
                   cup=.35, detail=1)

# Two rows of carrots: orange shoulders in the soil under feathery tops.
for k in range(8):
    foot = Vector((-.2 + (k % 4) * .11, EARTH, -.18 if k < 4 else .18))
    bed.lathe([(.016, -.01, CARROT), (.014, .012, lit(CARROT, 1.1)), (.001, .016, lit(CARROT, .8))], foot, sides=5, weather=False)
    for i in range(4):
        a = tau * i / 4 + k
        tip = foot + Vector((cos(a) * .05, pick.uniform(.12, .16), sin(a) * .05))
        bed.tube([foot + Vector((0, .014, 0)), tip], [.003, .002], FROND[0], sides=3, part="Sway", flat=Vector((1, 0, 0)))
        bed.leaf(tip - (tip - foot) * .35, tip - foot, .07, *FROND, part="Sway", outline=species.PALMATE, spokes=6, rings=1, width=1.2, droop=.15)

# Rainbow chard: coloured stalks rising to broad, glossy, crinkled leaves.
for k, (x, z) in enumerate(((.42, -.18), (.42, .18), (.7, -.18), (.7, .18))):
    foot = Vector((x, EARTH, z))
    for i in range(5):
        a = tau * i / 5 + k
        stalk = STALKS[(i + k) % 3]
        top = foot + Vector((cos(a) * .06, pick.uniform(.12, .16), sin(a) * .06))
        bed.tube([foot, top], [.007, .005], stalk, sides=4, part="Sway", flat=Vector((1, 0, 0)))
        bed.leaf(top - (top - foot) * .1, Vector((cos(a) * .8, 1, sin(a) * .8)), pick.uniform(.14, .17), *CHARD, part="Sway", outline=species.CITRUS,
                 spokes=6, rings=2, width=1.5, fold=.06, droop=.3, wave=.1)

# Two painted markers pushed into the soil at the front.
for k, x in enumerate((-.5, .06)):
    at = Vector((x, EARTH, HALF_Z - .07))
    bed.board((.012, .16, .012), at + Vector((0, .07, 0)), STAKE, bevel=.003, wobble=.03)
    bed.board((.08, .04, .008), at + Vector((0, .15, .006)), mix(SIGNS[k], STAKE, .2), bevel=.003, wobble=.04)

bed.export()
