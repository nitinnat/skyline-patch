from math import cos, pi, sin

from mathutils import Matrix, Vector

from kit import BRASS, LINEN, MUSTARD, OAK, PINE, Piece, RUST, WALNUT, lit, rgb, spun

# The garden's almanac lying open on an oak reading slope on the cottage's window seat, where the seat's cushion tops
# out at SEAT. The slope leans back towards the wall on two cheeks over a base board, with a lip along its front. The
# book is bound in green cloth with brass corners; its pages bow up from the spine, the left ruled with a bar chart of
# the year's frosts and a drawn moon, the right with lines of writing, and a rust ribbon runs down the page and over the
# lip. A pencil lies on the base board before it. The frame is the larder's: the middle of the tile at the origin, the
# wall at z = -.5.
almanac = Piece(598)
SEAT = .642
MIDDLE = -.2
LEAN = .42
COVER = rgb(0x4f6b52)
PAGE = rgb(0xefe6d2)
INK = rgb(0x4a4038)

almanac.box((.38, .02, .28), (0, SEAT + .01, MIDDLE), lit(OAK, .9), bevel=.005, shade=(.85, 1))
for side in (-1, 1):
    almanac.slab([(.08, .02), (.33, .02), (.33, .02 + .25 * sin(LEAN) / cos(LEAN))], .016, (side * .17, SEAT, 0), OAK, spun(pi / 2),
                 bevel=.003)
almanac.box((.3, .1, .016), (0, SEAT + .07, MIDDLE - .12), lit(OAK, .82), bevel=.003)

slope = spun(LEAN, "X")
FRONT = MIDDLE + .12
centre = Vector((0, SEAT + .034 + .13 * sin(LEAN), FRONT - .13 * cos(LEAN)))
place = Matrix.Translation(centre) @ slope
normal = slope.to_3x3() @ Vector((0, 1, 0))


def at(x, y, z):
    return place @ Vector((x, y, z))


almanac.box((.36, .016, .26), centre, WALNUT, slope, bevel=.004, shade=(.9, 1.04))
almanac.box((.36, .03, .016), at(0, .015, .138), lit(WALNUT, .9), slope, bevel=.004)

for side in (-1, 1):
    almanac.box((.17, .006, .25), at(side * .088, .011, 0), COVER, slope, bevel=.002, shade=(.85, 1.05))
    for z in (-.118, .118):
        almanac.box((.022, .008, .022), at(side * .166, .012, z), BRASS, slope, bevel=.002, part="Gloss")
almanac.tube([at(0, .006, -.125), at(0, .006, .125)], [.011, .011], lit(COVER, .85), sides=6, flat=normal)


# A page block's bowed top: from the spine it rises steeply, then settles almost level towards the fore-edge.
def height(u):
    return .014 + .021 * sin(pi / 2 * min(1, u / .35)) - .005 * u


def x_of(side, u):
    return side * (.004 + .158 * u)


STEPS = [k / 10 for k in range(11)]
for side in (-1, 1):
    top = [(at(x_of(side, u), height(u), z), lit(PAGE, .9 + .12 * min(1, u / .35))) for z in (-.118, .118) for u in STEPS]
    low = [(at(x_of(side, u), .014, z), lit(PAGE, .78)) for z in (-.118, .118) for u in STEPS]
    vertices = [p for p, _ in top + low]
    colors = [c for _, c in top + low]
    n = len(STEPS)
    back, front, back_low, front_low = 0, n, 2 * n, 3 * n
    faces = []
    for k in range(n - 1):
        faces.append((back + k, back + k + 1, front + k + 1, front + k))
        faces.append((front + k, front + k + 1, front_low + k + 1, front_low + k))
        faces.append((back_low + k, back_low + k + 1, back + k + 1, back + k))
    faces.append((back + n - 1, back_low + n - 1, front_low + n - 1, front + n - 1))
    if side < 0:
        faces = [face[::-1] for face in faces]
    almanac.surface(vertices, faces, colors, smooth=True)

for k, tall in enumerate((.05, .08, .11, .09, .06, .03, .02, .04)):
    u = .42 + k * .065
    almanac.box((.007, .0012, tall), at(x_of(-1, u), height(u) + .0008, .09 - tall / 2), lit(INK, 1 + .25 * (k % 2)), slope, spread=0,
                skip=("-y",))
almanac.box((.11, .0012, .0018), at(x_of(-1, .65), height(.65) + .0008, .093), INK, slope, spread=0, skip=("-y",))
almanac.disc(at(x_of(-1, .66), height(.66) + .0012, -.06), normal, .022, lit(INK, 1.6), sides=14)
almanac.disc(at(x_of(-1, .71), height(.71) + .0014, -.068), normal, .021, PAGE, sides=14)
for row in range(11):
    z = -.095 + row * .018
    words = almanac.random.randint(2, 4)
    u = .4
    for w in range(words):
        span = almanac.random.uniform(.08, .17) if row % 4 else .12
        if u + span > .95:
            break
        middle = u + span / 2
        almanac.box((.158 * span, .0012, .004), at(x_of(1, middle), height(middle) + .0008, z), lit(INK, 1.2), slope, spread=.1,
                    skip=("-y",))
        u += span + .04

almanac.tube([at(.012, height(.07) + .002, -.1), at(.014, height(.08) + .002, .08), at(.016, .036, .128), at(.018, .01, .15),
               at(.02, -.06, .152)], [.0035] * 5, RUST, sides=4, flat=normal)

pencil = Vector((-.1, SEAT + .026, FRONT + .045))
tip = pencil + Vector((.16, 0, .012))
almanac.tube([pencil, tip], [.0055, .0055], MUSTARD, sides=6, flat=Vector((0, 0, 1)))
almanac.tube([tip, tip + Vector((.022, 0, .0016)), tip + Vector((.03, 0, .0022))], [.0055, .0018, .0005], PINE, sides=6, flat=Vector((0, 0, 1)))
almanac.tube([pencil - Vector((.012, 0, .001)), pencil], [.0058, .0058], lit(BRASS, .9), sides=6, flat=Vector((0, 0, 1)), part="Gloss")
almanac.tube([pencil - Vector((.024, 0, .002)), pencil - Vector((.012, 0, .001))], [.0056, .0056], lit(LINEN, .9), sides=6,
             flat=Vector((0, 0, 1)))

almanac.export()
