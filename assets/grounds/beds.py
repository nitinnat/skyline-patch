from math import pi, sin

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# The vegetable bed's pieces, each a node of its own that the game lays to the bed's size: cedar boards for the lower
# and upper course and the cap rail, each a tile long and stretched only along its length; the square post inside each
# corner; a tile of loose soil; and a lath of the square-foot lattice, a tile long. Every piece stands at its own height
# in the bed, the middle of its length at the origin.
CEDAR = [rgb(c) for c in (0xcf9265, 0xc4875a, 0xd69c6e, 0xbf8054)]
GRAIN = rgb(0x96603b)
END_GRAIN = rgb(0xe6bf8f)
BLEACHED = rgb(0xddb187)
POST_WOOD = rgb(0xb27a50)
SOIL = (rgb(0x926a4b), rgb(0xac835f))
LATTICE = rgb(0xd8c39a)
BOARD_T, BOARD_H, CAP_T, CAP_W, POST = .125, .22, .05, .21, .2
FRAME_H = 2 * BOARD_H + CAP_T
SOIL_Y = FRAME_H - .1
# The ends of a board, which keep their length when the board is stretched; the game stretches only what lies between.
END = .04

kit = Piece(383)
pick = kit.random


# A board a tile long along x, `tall` high and `deep` across, its foot at `y`: chamfered along its length, the grain
# streaking along it on every long face, its top a little sun-bleached and its sawn ends light.
def board(y, tall, deep, color, seed):
    c = .012
    rows = 8
    side = [(-deep / 2, y + c + (tall - 2 * c) * k / rows) for k in range(rows + 1)]
    top = [(-deep / 2 + c + (deep - 2 * c) * k / 3, y + tall) for k in range(4)]
    profile = [(-deep / 2 + c, y), *side, *top, *[(-z, h) for z, h in side[::-1]], (deep / 2 - c, y)]
    stations = [-.5, -.5 + END / 2, -.5 + END, -.25, 0, .25, .5 - END, .5 - END / 2, .5]
    wave = 1 + pick.uniform(0, 2)

    def paint(x, z, h):
        across = z if h >= y + tall - 1e-4 else h
        streak = max(0, sin(across * 40 + sin(x * wave * 4 + seed) * 2.5 + seed)) ** 4 * .5
        tone = mix(color, GRAIN, streak)
        if h >= y + tall - 1e-4:
            tone = mix(tone, BLEACHED, .3)
        return mix(tone, END_GRAIN, .55) if abs(x) > .5 - END / 4 else tone

    ring = len(profile)
    vertices, colors, faces = [], [], []
    for s, x in enumerate(stations):
        inset = c if s in (0, len(stations) - 1) else 0
        for z, h in profile:
            pz = max(-deep / 2 + inset, min(deep / 2 - inset, z))
            ph = max(y, min(y + tall - inset, h))
            vertices.append(Vector((x, ph, pz)))
            colors.append(lit(paint(x, pz, ph), 1 + .03 * sin(x * 17 + seed)))
        if s:
            for k in range(ring):
                a, b = (s - 1) * ring + k, (s - 1) * ring + (k + 1) % ring
                faces.append((a, b, b + ring, a + ring))
    faces.append(tuple(reversed(range(ring))))
    faces.append(tuple(range(len(vertices) - ring, len(vertices))))
    kit.surface(vertices, faces, colors, weather=y < .1)


for course, y in (("Low", 0), ("High", BOARD_H)):
    for k in range(3):
        kit.layer = f"Board{course}{k}"
        board(y, BOARD_H - .012, BOARD_T, CEDAR[(k + (course == "High")) % 4], pick.uniform(0, 10))
for k in range(2):
    kit.layer = f"Cap{k}"
    board(2 * BOARD_H, CAP_T, CAP_W, CEDAR[2 + k], pick.uniform(0, 10))

# The square post inside a corner, a little proud of the cap, its top showing end grain.
kit.layer = "Post"
tall = FRAME_H + .05
kit.box((POST, tall, POST), (0, tall / 2, 0), POST_WOOD, bevel=.03, shade=(.82, 1.05))
kit.box((POST - .05, .004, POST - .05), (0, tall + .001, 0), END_GRAIN, bevel=.001, weather=False)
for z in (-1, 1):
    kit.nail((0, BOARD_H * .5, z * (POST / 2 + .001)), (0, 0, z), .012)


# A tile of loose, light potting mix: crumbled into low clods, darker in the hollows, and level at its edges, which lie
# under the lattice. Its middle is at the origin and its surface a little below the cap.
def soil(variant):
    kit.layer = f"Soil{variant}"
    n = 4
    seed = pick.uniform(0, 10)
    vertices, colors, faces = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            x, z = -.5 + i / n, -.5 + j / n
            edge = sin(pi * (x + .5)) * sin(pi * (z + .5))
            lump = edge * (.012 * sin(x * 13 + seed) * sin(z * 11 - seed) + pick.uniform(-.006, .008))
            vertices.append(Vector((x, SOIL_Y + lump, z)))
            colors.append(lit(mix(*SOIL, .5 + 12 * lump + pick.uniform(-.15, .15)), 1))
            if i and j:
                a = j * (n + 1) + i
                faces.append((a - n - 2, a - n - 1, a, a - 1)[::-1] if (i + j) % 2 else (a - 1, a, a - n - 1, a - n - 2))
    kit.surface(vertices, faces, colors, smooth=True, weather=False)
    for _ in range(2):
        at = Vector((pick.uniform(-.35, .35), SOIL_Y, pick.uniform(-.35, .35)))
        size = pick.uniform(.025, .04)
        kit.blob(at, (size, size * .5, size), lit(SOIL[0], pick.uniform(.85, 1)), sides=5, rings=2, lumps=.3)


for variant in range(3):
    soil(variant)

# A lath of the square-foot lattice, a tile long along x, laid just above the soil.
kit.layer = "Lath"
kit.box((1, .022, .035), (0, SOIL_Y + .03 + .011, 0), LATTICE, bevel=.004, shade=(.85, 1.04), spread=.02, weather=False)

kit.layer = None
kit.export()
