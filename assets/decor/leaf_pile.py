from math import cos, sin, sqrt, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# A raked heap of fallen leaves in reds, ambers and browns: a mound of matted leaves, more lying on it and round its
# edge, and on top the loose ones that `Scatter` when someone walks through the heap.
AUTUMN = [rgb(c) for c in (0xd9472e, 0xe9a23b, 0xc8662e, 0xf0c04a, 0xa8452a, 0xb8602a, 0x8a5a2a)]
MATTED = rgb(0x8a4a26)

heap = Piece(334)
pick = heap.random


def height(x, z):
    return .15 * sqrt(max(0, 1 - (x / .42) ** 2 - (z / .38) ** 2))


# A leaf lying at `at`, pointed at `turn`, folded a little along its midrib, its edge darker than its middle.
def leaf(at, turn, tilt, size, part="Body"):
    color = lit(pick.choice(AUTUMN), pick.uniform(.9, 1.08))
    spin = Matrix.Rotation(turn, 3, "Y") @ Matrix.Rotation(tilt[0], 3, "X") @ Matrix.Rotation(tilt[1], 3, "Z")
    w, l = size * .55, size
    outline = [(0, -l * .5), (-w * .7, -l * .2), (-w, l * .15), (0, l * .5), (w, l * .15), (w * .7, -l * .2)]
    rib = .012 * size / .06
    points = [Vector((0, rib, 0))] + [Vector((x, 0, z)) for x, z in outline]
    points = [Vector(at) + spin @ p for p in points]
    edge = mix(color, rgb(0x5a3018), .35)
    colors = [lit(color, 1.12)] + [edge] * 6
    fan = [(0, 1 + (k + 1) % 6, 1 + k) for k in range(6)]
    heap.surface(points, fan + [face[::-1] for face in fan], colors, part, weather=False)


heap.blob((0, -.04, 0), (.43, .18, .39), MATTED, sides=14, rings=5, lumps=.1)
for k in range(240):
    a, r = pick.uniform(0, tau), sqrt(pick.random())
    x, z = cos(a) * r * .4, sin(a) * r * .36
    leaf((x, height(x, z) + .006, z), pick.uniform(0, tau), (pick.uniform(-.5, .5), pick.uniform(-.5, .5)), pick.uniform(.055, .085))
for k in range(16):
    a = tau * k / 16 + pick.uniform(-.15, .15)
    r = pick.uniform(.4, .46)
    leaf((cos(a) * r, .006, sin(a) * r * .92), pick.uniform(0, tau), (pick.uniform(-.15, .15), pick.uniform(-.15, .15)), pick.uniform(.05, .065))
for k in range(36):
    a, r = pick.uniform(0, tau), sqrt(pick.random()) * .85
    x, z = cos(a) * r * .4, sin(a) * r * .36
    leaf((x, height(x, z) + .016, z), pick.uniform(0, tau), (pick.uniform(-.6, .6), pick.uniform(-.6, .6)), pick.uniform(.05, .07), f"Scatter{k}")

heap.export()
