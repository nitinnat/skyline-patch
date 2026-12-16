from math import cos, pi, sin

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb

# What stands at a plot of land not yet bought, and the brook's crossing, each a node of its own: the short post the
# rope is tied to, the rope itself a tile long along x between two posts' tops and sagging, a faded pennant in each of
# three colours hanging from the rope at the origin, the "For sale" stake with the board its words are painted on, and
# the arched plank footbridge, a tile and a half long along x, its middle at the origin.
WOOD = rgb(0x9b6b43)
DARK = rgb(0x6b4a2f)
ROPE = rgb(0xd8c59a)
PENNANTS = [rgb(c) for c in (0xefe3c4, 0x9db38a, 0xc9825f)]
PLANK = (rgb(0x9b6b43), rgb(0xa77852))
STONE = rgb(0x9c968a)
TOP, SAG = .62, .06

kit = Piece(397)

# The post, split and a little out of true, with a rope lashed round under its flat cap.
kit.layer = "SalePost"
kit.lathe([(.062, 0, lit(WOOD, .75)), (.06, .2, WOOD), (.054, .58, lit(WOOD, 1.05)), (.05, .66, WOOD)], (0, 0, 0), sides=7, smooth=False)
kit.lathe([(.07, .66, DARK), (.07, .69, lit(DARK, 1.1)), (.05, .7, DARK)], (0, 0, 0), sides=7, smooth=False)
kit.lathe([(.058, TOP - .025, lit(ROPE, .85)), (.062, TOP, ROPE), (.058, TOP + .025, lit(ROPE, .85))], (0, 0, 0), sides=7, weather=False)

# The rope, a tile long between posts at its ends, twisted so its strands catch the light.
kit.layer = "Rope"
stations = 15
path = [Vector((-.5 + k / (stations - 1), TOP - SAG * 4 * (k / (stations - 1)) * (1 - k / (stations - 1)), 0)) for k in range(stations)]
vertices, colors, faces = [], [], []
for k, point in enumerate(path):
    for i in range(6):
        a = pi * i / 3 + k * .9
        vertices.append(point + Vector((0, .024 * cos(a), .024 * sin(a))))
        colors.append(lit(ROPE, .8 + .25 * max(0, cos(a - 1)) + .08 * ((i + k) % 2)))
        if k:
            j = (i + 1) % 6
            faces.append(((k - 1) * 6 + i, (k - 1) * 6 + j, k * 6 + j, k * 6 + i))
faces += [tuple(reversed(range(6))), tuple(range(len(vertices) - 6, len(vertices)))]
kit.surface(vertices, faces, colors, smooth=True, weather=False)


# A faded cotton pennant hung by its top edge on the rope, a little curled and frayed at its point.
def pennant(k, color):
    kit.layer = f"Pennant{k}"
    rows = 4
    vertices, colors, faces = [], [], []
    for r in range(rows + 1):
        t = r / rows
        half = .075 * (1 - t)
        for x in (-half, 0, half):
            vertices.append(Vector((x, -.02 - .16 * t, .012 * sin(pi * t) + .01 * x / .075 * t)))
            colors.append(lit(mix(color, (.85, .82, .72), .15 * t), .92 + .1 * (x > 0) - .08 * t))
        if r:
            a = (r - 1) * 3
            faces += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    kit.surface(vertices, faces + [face[::-1] for face in faces], colors, smooth=True, weather=False)
    kit.box((.16, .014, .012), (0, -.016, 0), lit(color, .8), bevel=.004, weather=False)


for k, color in enumerate(PENNANTS):
    pennant(k, color)

# The stake: a dark post with the board on its face, framed and nailed, its words painted on by the game.
kit.layer = "Stake"
kit.board((.1, 1.42, .1), (0, .71, 0), DARK, bevel=.02, wobble=.006, skip=("-y",), shade=(.75, 1.05))
kit.board((1.02, .56, .05), (0, 1.12, .055), WOOD, bevel=.018, wobble=.006)
for y in (.86, 1.38):
    kit.board((1.04, .04, .06), (0, y, .06), lit(DARK, 1.1), bevel=.01, wobble=.004)
for x in (-.47, .47):
    for y in (.96, 1.28):
        kit.nail((x, y, .081), (0, 0, 1), .01)
kit.board((.06, .08, .03), (0, 1.43, .01), DARK, bevel=.01)


# The footbridge: seven planks over two curved stringers, arching up in the middle, with a rail on posts each side.
def rise(x):
    return .07 * cos(x * 1.6)


kit.layer = "Footbridge"
for side in (-.3, .3):
    path = [Vector((x, rise(x) + .02, side)) for x in (-.72, -.48, -.24, 0, .24, .48, .72)]
    kit.tube(path, [.04] * len(path), lit(DARK, .9), sides=5, flat=Vector((0, 0, 1)))
for side in (-.37, .37):
    for x in (-.72, .72):
        kit.box((.18, .06, .14), (x, .03, side), STONE, bevel=.02, shade=(.75, 1.05))
for k in range(-3, 4):
    x = k * .2
    tilt = Matrix.Rotation(-1.6 * .07 * sin(x * 1.6), 4, "Z")
    kit.board((.18, .05, .78), (x, .07 + rise(x), 0), PLANK[k % 2], tilt, bevel=.012, wobble=.012, shade=(.82, 1.05))
    for z in (-.3, .3):
        kit.nail((x, .096 + rise(x), z), (0, 1, 0), .009, IRON)
for side in (-.37, .37):
    kit.beam((-.75, .42, side), (.75, .42, side), (.06, .06), DARK, wobble=.006)
    for x in (-.62, 0, .62):
        tall = .38 + (0 if x else .06)
        kit.board((.06, tall, .06), (x, .06 + tall / 2, side), DARK, bevel=.01, wobble=.006, skip=("-y",))

kit.layer = None
kit.export()
