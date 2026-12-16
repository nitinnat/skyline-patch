from math import cos, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A six-sided garden gazebo on a stone plinth: a boarded deck with a step up at the open side facing +z, six white
# posts with brackets under a moulded eave, railings with square balusters round the other five sides and benches
# along the three at the back. The roof is hipped in six faces of sage shingles laid in courses, with ridge boards on
# the hips, a little cupola with its own cap, and a bronze finial. A lantern hangs from the middle of the ceiling, its
# glass the `Lamp` the game lights at dusk.
WHITE = rgb(0xece5d6)
TRIM = rgb(0xdcd3c1)
DECK = rgb(0xb88a5a)
GAP = rgb(0x7d5a3a)
PLINTH = rgb(0x8f7d66)
ROOF = (rgb(0x5b7262), rgb(0x637a69), rgb(0x566c5d))
RIDGE = rgb(0x4d6354)
BRONZE = rgb(0x8a6a42)
GLASS = rgb(0xf3e6c4)
POSTS, HEIGHT, FLOOR = 1.22, 2.35, .16
EAVE = HEIGHT + .16

gazebo = Piece(373)
pick = gazebo.random


def corner(k, r, y=0):
    a = tau * k / 6
    return Vector((r * cos(a), y, r * sin(a)))


def hexagon(rings, sides=6):
    gazebo.band(rings, (0, 0, 0), sides=sides, cap=True, smooth=False, phase=0)


# The plinth, its top a course of stone, and the deck on it, boarded across x.
hexagon([(1.44, 0, lit(PLINTH, .62)), (1.44, .1, PLINTH), (1.42, .12, lit(PLINTH, 1.1))])
hexagon([(1.37, .12, lit(DECK, .8)), (1.37, FLOOR, DECK)])
for k in range(-6, 7):
    span = 2.2 * (1 - (k / 7.2) ** 2) ** .5
    gazebo.box((span, .003, .012), (0, FLOOR + .0015, k * .19), GAP, skip=("-y",))
for y, depth, z in ((.04, .28, 1.36), (.1, .14, 1.3)):
    gazebo.board((.9, .08 if y < .05 else .06, depth), (0, y, z), DECK, bevel=.012, wobble=.004)

# The posts, their feet and the brackets under the eave.
for k in range(6):
    foot = corner(k, POSTS)
    gazebo.box((.13, .08, .13), foot + Vector((0, FLOOR + .04, 0)), TRIM, bevel=.012, skip=("-y",))
    gazebo.board((.1, HEIGHT, .1), foot + Vector((0, FLOOR + HEIGHT / 2, 0)), WHITE, bevel=.012, wobble=.003, shade=(.84, 1.03))
    for j in (k - 1, k + 1):
        inward = (corner(j, POSTS) - foot).normalized()
        gazebo.beam(foot + Vector((0, HEIGHT - .22, 0)), foot + inward * .24 + Vector((0, HEIGHT + .05, 0)), (.04, .05), TRIM, wobble=.003)


# A board along the side from corner `k` to the next, at height `y`, `inset` of the way in to the middle.
def along(k, size, y, color, inset=1.0):
    a, b = corner(k, POSTS), corner(k + 1, POSTS)
    spin = (b - a).to_track_quat("X", "Y").to_matrix().to_4x4()
    gazebo.board(size, (a + b) / 2 * inset + Vector((0, y, 0)), color, spin, bevel=.01, wobble=.003)


# The side between corners 1 and 2 faces +z and is left open as the way in.
for k in range(6):
    along(k, (POSTS, .12, .07), HEIGHT + .1, WHITE)
    if k == 1:
        continue
    for y in (.42, .88):
        along(k, (POSTS - .08, .05, .07), y, WHITE)
    a, b = corner(k, POSTS), corner(k + 1, POSTS)
    for s in range(1, 7):
        gazebo.box((.035, .44, .035), a.lerp(b, s / 7) + Vector((0, .65, 0)), TRIM, skip=("+y", "-y"), shade=(.82, 1.04))
    if k in (3, 4, 5):
        along(k, (POSTS - .2, .04, .26), .5, DECK, .84)

# The roof: a fascia under the eave, a ceiling, then courses of shingles stepping in and up to the cupola, each course's
# butt proud of the one above it.
hexagon([(1.7, EAVE - .035, lit(TRIM, .8)), (1.7, EAVE + .015, TRIM)])
gazebo.face([corner(k, 1.62, EAVE - .035) for k in range(6)], [lit(TRIM, .75)] * 6, weather=False)
COURSES = 5
radii = [1.72 - k * 1.56 / COURSES for k in range(COURSES + 1)]
heights = [EAVE + .015 + k * .945 / COURSES for k in range(COURSES + 1)]
rings = []
for k in range(COURSES):
    color = ROOF[k % 3]
    rings += [(radii[k] + .03, heights[k] - (.03 if k else 0), lit(color, .6)), (radii[k + 1] - .01, heights[k + 1], lit(color, 1.06))]
gazebo.band(rings, (0, 0, 0), sides=6, smooth=False, phase=0)
for k in range(6):
    gazebo.beam(corner(k, 1.75, EAVE + .04), corner(k, .16, EAVE + 1.0), (.06, .05), RIDGE, wobble=.002, bevel=.012)
hexagon([(.16, EAVE + .96, WHITE), (.16, EAVE + 1.14, lit(WHITE, 1.05))])
for k in range(6):
    gazebo.box((.01, .1, .06), corner(k + .5, .16, EAVE + 1.05), GLASS, Matrix.Rotation(-tau * (k + .5) / 6, 4, "Y"), skip=("-x",), weather=False,
               shade=(.4, .5))
gazebo.band([(.25, EAVE + 1.14, lit(ROOF[0], .7)), (.24, EAVE + 1.16, ROOF[0]), (.02, EAVE + 1.38, lit(ROOF[0], 1.12))], (0, 0, 0), sides=6,
            smooth=False, phase=0)
gazebo.lathe([(.03, EAVE + 1.36, BRONZE), (.02, EAVE + 1.41, lit(BRONZE, 1.1)), (.04, EAVE + 1.46, lit(BRONZE, 1.2)), (.012, EAVE + 1.54, BRONZE),
              (.001, EAVE + 1.56, lit(BRONZE, 1.3))], (0, 0, 0), sides=8)

# The lantern on its chain from the ceiling.
LANTERN = HEIGHT - .25
gazebo.tube([(0, EAVE + .2, 0), (0, LANTERN + .12, 0)], [.004, .004], IRON, sides=3, flat=Vector((1, 0, 0)))
gazebo.lathe([(.1, LANTERN + .085, IRON), (.08, LANTERN + .11, lit(IRON, 1.15)), (.015, LANTERN + .16, IRON)], (0, 0, 0), sides=6, smooth=False)
gazebo.lathe([(.06, LANTERN - .08, GLASS), (.075, LANTERN + .085, GLASS)], (0, 0, 0), sides=6, part="Lamp", smooth=False, weather=False)
for k in range(6):
    gazebo.tube([corner(k + .5, .062, LANTERN - .08), corner(k + .5, .077, LANTERN + .085)], [.005, .005], IRON, sides=3,
                flat=Vector((0, 0, 1)) if k % 3 else Vector((1, 0, 0)))
gazebo.lathe([(.065, LANTERN - .1, IRON), (.065, LANTERN - .08, lit(IRON, 1.1))], (0, 0, 0), sides=6, smooth=False)

gazebo.export()
