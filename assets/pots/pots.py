from math import atan2, cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# The balconies' pots, each a node of its own in one file, in the game's frame with the middle of the pot at the origin
# and the floor at y = 0. A round pot of each size the game knows stands on its saucer: a foot ring, a slight taper, a
# pooled collar under a rolled rim with real wall thickness, and the rim falling inside to the soil. A long trough on
# four feet, as tall as the medium pot and three times as long as it is deep, is laid by the game to any footprint that
# is not square: everything inside `TroughCore` (its straight run) is stretched along its length, everything past it
# (its ends and corners) only moved, so its rim and walls keep their thickness on every side.
# Each vessel is drawn in every finish, terracotta and a deep and a cream glaze, its colour fired into its vertices:
# clay mottle and a salt bloom on terracotta; on the glazes, glaze breaking pale over the rim and pooling dark in the
# collar, run in faint streaks and stopping at a wavy line above a raw clay foot. Each has its `Soil` apart: a crumbly
# mound with bark chips and specks of perlite in it.
SIZES = {"S": (.24, .3), "M": (.31, .4), "L": (.4, .5)}
SIDES = 36
FINISHES = {
    "Terracotta": {"body": rgb(0xa95f3e), "bloom": rgb(0xdccbb0)},
    "Indigo": {"body": rgb(0x3d5874), "pool": rgb(0x22344a), "break": rgb(0x8a9aa4), "clay": rgb(0xae8462)},
    "Cream": {"body": rgb(0xe2d5b9), "pool": rgb(0xc4ae8c), "break": rgb(0xb98a62), "clay": rgb(0xb88c68)},
}
SOIL = (rgb(0x3a291e), rgb(0x56402f))
BARK = (rgb(0x7a4e30), rgb(0x5e3a24), rgb(0x8b6040))
PERLITE = rgb(0xe9e5d9)
FLOOR = .03
SOIL_AT = .92

pots = Piece(407)
pick = pots.random


# The pot's section from the middle of its underside out over its foot, up its side, over the rim and down inside to
# below the soil: (radius, height, edge, inside), radius over the pot's and height over its height, standing at `floor`.
# `edge` is how sharply the clay turns there, where glaze breaks thin (+) or pools thick (-).
def section(floor):
    return [
        (.001, floor + .012, 0, True), (.56, floor + .012, 0, True), (.6, floor + .002, 0, False), (.69, floor, .3, False),
        (.715, floor + .008, .6, False), (.725, floor + .03, .2, False), (.712, floor + .048, -.7, False), (.73, floor + .066, 0, False),
        (.77, .22, 0, False), (.815, .4, 0, False), (.86, .58, 0, False), (.9, .74, -.2, False), (.915, .785, -.9, False),
        (.97, .797, -.5, False), (1.04, .808, .1, False), (1.085, .835, .5, False), (1.105, .875, .6, False), (1.108, .92, .5, False),
        (1.095, .962, .7, False), (1.06, .99, .9, False), (1.01, 1, .9, False), (.965, .997, .6, False), (.935, .985, .3, False),
        (.915, .96, 0, True), (.905, .93, 0, True), (.897, .885, 0, True),
    ]


SAUCER = [
    (.001, .004, 0, True), (.8, .004, 0, True), (.86, 0, .2, False), (.94, 0, .3, False), (.965, .012, .4, False), (.99, .06, 0, False),
    (1.005, .1, .5, False), (1, .112, .9, False), (.985, .113, .9, False), (.968, .1, .3, False), (.95, .05, -.3, False),
    (.92, FLOOR, -.6, False), (.75, FLOOR, -.2, False), (.001, FLOOR, 0, False),
]


def mottle(p, seed):
    return (sin(31 * p.x + 17 * p.y + seed) * sin(23 * p.z - 29 * p.y + 2 * seed)
            + .5 * sin(67 * p.x + 53 * p.z + 41 * p.y + 3 * seed) + .3 * (pick.random() - .5))


def smooth(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


# The colour of the clay at `p`, a share `rise` of the way up the pot, where its section turns by `edge`. `around` runs
# round the pot for the glaze's runs and for its wavy edge, about `bare` up, under which the clay is raw; the inside
# darkens down to the soil.
def fired(finish, p, rise, edge, inside, around, bare, seed):
    look = FINISHES[finish]
    n = mottle(p, seed)
    if finish == "Terracotta":
        color = lit(look["body"], 1 + .08 * n + .06 * edge)
        bloom = (smooth(1 - (rise - FLOOR) / .3) * .5 + smooth((rise - .74) / .06) * smooth((.83 - rise) / .03) * .35) * (.55 + .45 * n)
        color = mix(color, look["bloom"], max(0, bloom))
    else:
        drip = bare + .018 * sin(3 * around + seed) + .01 * sin(7 * around + 2 * seed)
        if rise < drip:
            color = lit(look["clay"], 1 + .06 * n)
        else:
            color = mix(look["body"], look["pool"], max(0, -edge) * .65 + .45 * smooth(1 - (rise - drip) / .03))
            color = mix(color, look["break"], max(0, edge) * .4)
            color = lit(color, 1 + .05 * sin(9 * around + 4 * rise + seed) + .035 * n)
    if inside:
        color = lit(color, .5 + .35 * smooth((rise - .86) / .14))
    return lit(color, .84 + .16 * smooth((rise - FLOOR) / .06))


# A turned shape from `rings` of (radius, height, edge, inside), each ring `SIDES` points round.
def turn(rings, radius, tall, finish, seed, bare):
    vertices, colors, faces = [], [], []
    for k, (r, y, edge, inside) in enumerate(rings):
        for i in range(SIDES):
            a = tau * i / SIDES
            p = Vector((r * radius * cos(a), y * tall, r * radius * sin(a)))
            vertices.append(p)
            colors.append(fired(finish, p, y, edge, inside, a, bare, seed))
            if k:
                s, t = k * SIDES + i, k * SIDES + (i + 1) % SIDES
                faces.append((s, t, t - SIDES, s - SIDES))
    pots.surface(vertices, faces, colors, finish, smooth=True, weather=False)


# The soil's surface over `outline(t, a)`, the point a share `t` of the way out at `a` round, mounded a little to the
# middle and lumpy, darker to its edge in the shadow of the rim; with bark chips and perlite scattered on it.
def soil(points, shades, faces, level, lumps, chips):
    def height(x, z):
        return level + lumps * (.6 * sin(71 * x + 3) * sin(59 * z + 1) + .4 * sin(113 * x - 97 * z))

    vertices = [Vector((x, height(x, z) + mound, z)) for x, z, mound in points]
    colors = [lit(mix(*SOIL, pick.random()), .7 + .3 * shade) for shade in shades]
    pots.surface(vertices, faces, colors, "Soil", smooth=True, weather=False)
    for x, z, size in chips:
        y = height(x, z) + .004
        if pick.random() < .7:
            w, d = size * pick.uniform(1, 1.6), size * pick.uniform(.5, .8)
            outline = [(-w, -d), (w * .2, -d * 1.1), (w, -d * .2), (w * .6, d), (-w * .7, d * .8)]
            spin = Matrix.Rotation(pick.uniform(0, tau), 4, "Y") @ Matrix.Rotation(pi / 2 + pick.uniform(-.3, .3), 4, "X")
            pots.slab(outline, size * .35, (x, y, z), pick.choice(BARK), spin, bevel=size * .1, part="Soil")
        else:
            pots.blob((x, y, z), (size * .45, size * .35, size * .45), lit(PERLITE, pick.uniform(.92, 1.04)), sides=5, rings=2, lumps=.25,
                      part="Soil")


def round_soil(radius, tall, count):
    rings, spokes = 6, 30
    points, shades, faces = [(0, 0, .015 * tall)], [1], []
    for j in range(1, rings + 1):
        t = j / rings
        for i in range(spokes):
            a = tau * (i + .5 * (j % 2)) / spokes
            points.append((.915 * radius * t * cos(a), .915 * radius * t * sin(a), .015 * tall * (1 - t * t)))
            shades.append(1 - .45 * smooth((t - .6) / .4))
    for i in range(spokes):
        faces.append((0, 1 + (i + 1) % spokes, 1 + i))
    for j in range(1, rings):
        for i in range(spokes):
            a, b = 1 + (j - 1) * spokes + i, 1 + (j - 1) * spokes + (i + 1) % spokes
            faces.append((a, b, b + spokes, a + spokes))
    chips = []
    for _ in range(count):
        a, t = pick.uniform(0, tau), .78 * radius * pick.random() ** .5
        chips.append((t * cos(a), t * sin(a), pick.uniform(.012, .018) * radius / .31))
    soil(points, shades, faces, (SOIL_AT - .015) * tall, .006 * tall, chips)


for size, (radius, tall) in SIZES.items():
    pots.layer = f"Pot{size}"
    for finish in FINISHES:
        seed = pick.uniform(0, 6)
        turn(SAUCER, radius, tall, finish, seed, -1)
        turn([(r, y + .001 / tall, edge, inside) for r, y, edge, inside in section(FLOOR)], radius, tall, finish, seed, FLOOR + .1)
    round_soil(radius, tall, {"S": 8, "M": 11, "L": 15}[size])

# The trough, as long as three of its depth, which is a medium pot's across its rim.
RADIUS, TALL = SIZES["M"]
HZ = 1.108 * RADIUS
HX = 3 * HZ
CORNER = .12
CORE = (.8, .15)
FEET = .08


def straight(length, core, segments):
    inner = [-core + 2 * core * i / segments for i in range(segments + 1)]
    return [-length] + inner + [length]


# The trough's ring `d` in from its outer rim: a rectangle with rounded corners, from its +x side round to its -z side,
# with points on the edge of the straight run so the game can stretch only that.
def ring(d):
    ax, az = HX - d, HZ - d
    rc = max(.015, CORNER - d)
    lx, lz = ax - rc, az - rc
    xs, zs = straight(lx, CORE[0], 12), straight(lz, CORE[1], 4)

    def corner(cx, cz, start):
        return [(cx + rc * cos(start + pi / 2 * k / 4), cz + rc * sin(start + pi / 2 * k / 4)) for k in range(1, 4)]

    return ([(ax, z) for z in zs] + corner(lx, lz, 0) + [(x, az) for x in reversed(xs)] + corner(-lx, lz, pi / 2)
            + [(-ax, z) for z in reversed(zs)] + corner(-lx, -lz, pi) + [(x, -az) for x in xs] + corner(lx, -lz, 3 * pi / 2))


def trough(finish):
    seed = pick.uniform(0, 6)
    rings = section(FEET)[2:]
    vertices, colors, faces = [], [], []
    count = len(ring(0))
    for k, (r, y, edge, inside) in enumerate(rings):
        for i, (x, z) in enumerate(ring((1.108 - r) * RADIUS)):
            p = Vector((x, y * TALL, z))
            vertices.append(p)
            colors.append(fired(finish, p, y, edge, inside, 4 * atan2(z, x) + 9 * x, FEET + .1, seed))
            if k:
                s, t = k * count + i, k * count + (i + 1) % count
                faces.append((s, t, t - count, s - count))
    faces.append(tuple(range(count)))
    pots.surface(vertices, faces, colors, finish, smooth=True, weather=False)
    clay = FINISHES[finish].get("clay", FINISHES[finish]["body"])
    for x in (-1, 1):
        for z in (-1, 1):
            pots.box((.12, FEET * TALL + .004, .1), (x * (HX - .14), (FEET * TALL + .004) / 2, z * (HZ - .11)), clay, bevel=.012, skip=("-y",),
                     shade=(.8, 1), part=finish)


def trough_soil():
    d = (1.108 - .905) * RADIUS - .004
    ax, az = HX - d, HZ - d
    rc = max(.015, CORNER - d)
    xs, zs = straight(ax, CORE[0], 14), straight(az, CORE[1], 4)
    points, shades = [], []
    for z in zs:
        for x in xs:
            ox, oz = max(0, abs(x) - (ax - rc)), max(0, abs(z) - (az - rc))
            pull = rc / (ox * ox + oz * oz) ** .5 if ox * ox + oz * oz > rc * rc else 1
            px = (ax - rc + ox * pull) * (1 if x > 0 else -1) if ox else x
            pz = (az - rc + oz * pull) * (1 if z > 0 else -1) if oz else z
            edge = max(abs(px) - (ax - .1), abs(pz) - (az - .1), 0) / .1
            points.append((px, pz, .015 * TALL * (1 - min(1, abs(pz) / az) ** 2)))
            shades.append(1 - .45 * smooth(edge))
    width = len(xs)
    faces = [(j * width + i, j * width + i + 1, (j + 1) * width + i + 1, (j + 1) * width + i) for j in range(len(zs) - 1) for i in range(width - 1)]
    chips = [(pick.uniform(-ax + .08, ax - .08), pick.uniform(-az + .07, az - .07), pick.uniform(.012, .018)) for _ in range(24)]
    soil(points, shades, [face[::-1] for face in faces], (SOIL_AT - .015) * TALL, .006 * TALL, chips)


pots.layer = "Trough"
for finish in FINISHES:
    trough(finish)
trough_soil()
pots.layer = None
pots.anchor("TroughCore", (CORE[0], 0, CORE[1]))

pots.export()
