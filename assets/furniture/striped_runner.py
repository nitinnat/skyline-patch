from math import sin

from mathutils import Vector

from kit import CREAM, FLOOR, MUSTARD, OATMEAL, Piece, RUST, SAGE, lit, mix, rgb, spun

# A flat-woven runner two tiles long: a cream ground crossed by bands of sage, rust and mustard between pinstripes of
# dark green, ribbed in its weave, bound along both long edges and knotted into a fringe at each end. It lies flat and
# casts no shadow.
rug = Piece(447_4)
LONG, WIDE = .88, .31
GREEN = rgb(0x4f5f58)
# The bands from the middle out to one end, each (width, colour).
HALF = [(.08, SAGE), (.1, CREAM), (.02, GREEN), (.03, CREAM), (.04, MUSTARD), (.03, CREAM), (.02, GREEN), (.12, CREAM), (.1, RUST), (.04, CREAM),
        (.06, SAGE), (.04, CREAM), (.03, RUST), (.06, CREAM), (.02, GREEN), (.07, RUST), (.02, CREAM)]
# Across the runner: (z, height, shade), its bound edges rolled down to the floor.
ACROSS = [(-WIDE, .001, .8), (-WIDE + .008, .007, .86), (-WIDE + .022, .009, .9), (-WIDE + .024, .009, 1), (-.1, .009, 1), (.1, .009, 1),
          (WIDE - .024, .009, 1), (WIDE - .022, .009, .9), (WIDE - .008, .007, .86), (WIDE, .001, .8)]

points, colors, faces = [], [], []
x, rib = -LONG, 0
for width, color in HALF[::-1] + HALF:
    ribs = max(1, round(width / .02))
    for k in range(ribs + 1):
        at = x + width * k / ribs
        for z, tall, shade in ACROSS:
            points.append(Vector((at, FLOOR + .002 + tall + .0015 * sin(at * 9 + z * 7), z)))
            bound = mix(color, OATMEAL, .45) if shade < 1 else color
            colors.append(lit(bound, shade * (.95 + .07 * ((rib + k) % 2)) * (1 + .03 * sin(z * 61 + at * 23))))
        if k:
            base = len(points) - 2 * len(ACROSS)
            faces += [(base + r, base + r + 1, base + len(ACROSS) + r + 1, base + len(ACROSS) + r) for r in range(len(ACROSS) - 1)]
    x += width
    rib += ribs
rug.surface(points, faces, colors, "Flat", smooth=True)

TASSELS = 24
for end in (-1, 1):
    for k in range(TASSELS):
        z = -WIDE + .012 + k * (2 * WIDE - .024) / (TASSELS - 1)
        turn = spun(rug.random.uniform(-.22, .22))
        rug.box((.014, .009, .016), (end * (LONG + .004), FLOOR + .0065, z), lit(CREAM, .86), spread=.04, part="Flat", skip=("-y",))
        rug.box((.06, .004, .011), Vector((end * (LONG + .01), FLOOR + .004, z)) + turn.to_3x3() @ Vector((end * .03, 0, 0)), lit(CREAM, .96), turn,
                spread=.06, part="Flat", skip=("-y",))

rug.export()
