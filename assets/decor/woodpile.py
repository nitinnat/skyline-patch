from math import cos, pi, sin, tan, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb

# A log store: two timber frames under a shingled roof whose ridge runs across, so the camera looks up its front slope,
# filled with split logs showing their pale end grain, and beside it a chopping block with an axe bitten into it and
# chips on the grass. The gable and barge boards stand upright, so snow on the slopes leaves the roof its pitch.
TIMBER = rgb(0x7f6247)
DARK = rgb(0x553b26)
BARK = [rgb(c) for c in (0x5e4230, 0x6b4a32, 0x54392a, 0x735239)]
GRAIN = rgb(0xe2c491)
HEART = rgb(0xb8834f)
SPLIT = rgb(0xa97b4c)
SHINGLES = [rgb(c) for c in (0x7a6655, 0x6c5a4a, 0x86705c, 0x615041)]
STEEL = rgb(0x6e747c)
HANDLE = rgb(0xb08a5a)
ENDS, BACK, FRONT = (-.43, .21), -.2, .2
RIDGE, RUN, PITCH = .79, .29, .49

pile = Piece(312)
pick = pile.random


# A log lying along z from `z0` to `z1` with its pith at `at`, its bark the outline `rim` about the pith: all the way
# round when it is `whole`, and otherwise closed by two split faces meeting at the pith. Each end shows rings of grain.
def log(at, rim, whole, z0, z1):
    at = Vector((at[0], at[1], 0))
    tone = pile.tone(pick.choice(BARK), .08)
    split = pile.tone(SPLIT, .06)
    pith = Vector()
    rim = [Vector((x, y, 0)) for x, y in rim]
    outline = rim if whole else [pith] + rim
    middle = sum(outline, Vector()) / len(outline)
    for k, (a, b) in enumerate(zip(outline, outline[1:] + outline[:1])):
        color = tone if whole or 0 < k < len(outline) - 1 else split
        corners = [at + a + Vector((0, 0, z0)), at + b + Vector((0, 0, z0)), at + b + Vector((0, 0, z1)), at + a + Vector((0, 0, z1))]
        if (b - a).cross(Vector((0, 0, 1))).dot(a + b - 2 * middle) > 0:
            corners.reverse()
        pile.face(corners, [lit(color, .8), lit(color, .95), lit(color, 1.05), lit(color, .9)])
    count = len(rim)
    fan = [(0, 1 + k, 1 + (k + 1) % count) for k in range(count if whole else count - 1)]
    for z, facing in ((z1, 1), (z0, -1)):
        grain = mix(GRAIN, HEART, pick.uniform(0, .3))
        vertices = [at + pith + Vector((0, 0, z))] + [at + p + Vector((0, 0, z)) for p in rim]
        colors = [lit(HEART, .85)] + [lit(grain, pick.uniform(.95, 1.08)) for _ in rim]
        pile.surface(vertices, fan if facing > 0 else [face[::-1] for face in fan], colors, weather=False)


def round_log(r):
    return [(r * cos(tau * k / 7 + .3) * pick.uniform(.94, 1.04), r * sin(tau * k / 7 + .3) * pick.uniform(.94, 1.04)) for k in range(7)]


# A split piece's bark: an arc round its pith, which sits at a corner between two split faces.
def wedge(r, start, sweep):
    return [(r * cos(start + sweep * k / 3), r * sin(start + sweep * k / 3)) for k in range(4)]


# The two frames: a sill, two posts, a plate under each eave and a tie across.
for x in ENDS:
    pile.board((.06, .05, .5), (x, .025, 0), DARK, bevel=.01, wobble=.01)
    for z in (BACK, FRONT):
        pile.board((.055, .62, .055), (x, .335, z), TIMBER, bevel=.01, skip=("-y",), wobble=.008, shade=(.75, 1.05))
    pile.board((.05, .045, .48), (x, .64, 0), TIMBER, bevel=.008, wobble=.006)
    pile.beam((x, .07, FRONT - .03), (x, .3, BACK + .03), (.035, .025), lit(TIMBER, .9), wobble=.006)
for z in (BACK, FRONT):
    pile.board((ENDS[1] - ENDS[0] + .08, .05, .05), ((ENDS[0] + ENDS[1]) / 2, .645, z), lit(TIMBER, .95), bevel=.008, wobble=.004)
for x in (-.38, .15):
    pile.board((.05, .035, .44), (x, .05, 0), DARK, bevel=.008, wobble=.01)

# The logs, a mix of rounds and split pieces in rows, their front ends a little ragged.
y = .085
for row in range(6):
    r = .052
    x = ENDS[0] + .035 + r + (row % 2) * .02
    while x < ENDS[1] - .035 - r * .8:
        size = r * pick.uniform(.82, 1.08)
        z1 = FRONT - .005 + pick.uniform(-.03, .015)
        z0 = z1 - pick.uniform(.37, .4)
        kind = pick.random()
        if kind < .45:
            log((x, y), round_log(size), True, z0, z1)
        else:
            sweep = pick.choice((pi / 2, 2 * pi / 3, pi))
            start = pick.uniform(0, tau)
            log((x - size * .3 * cos(start + sweep / 2), y - size * .3 * sin(start + sweep / 2)), wedge(size * 1.15, start, sweep), False, z0, z1)
        x += size * 2.02
    y += r * 1.72

# The roof: shingled slopes falling to front and back from a ridge across, gable boards filling each end and barge
# boards along its rakes.
left, right = ENDS[0] - .07, ENDS[1] + .07
rise = RUN * tan(PITCH)
ridge = Vector((left, RIDGE, 0))
for side in (1, -1):
    down = Vector((0, -sin(PITCH), side * cos(PITCH)))
    pile.shingles(ridge, (1, 0, 0), down, right - left, RUN / cos(PITCH) + .03, SHINGLES, .14, .1, .012, butts=True)
    pile.board((right - left + .02, .05, .02), ((left + right) / 2, RIDGE - rise - .03, side * (RUN + .005)), DARK, bevel=.006, wobble=.004)
for x in ENDS:
    pile.slab([(-.22, 0), (.22, 0), (0, .2 * tan(PITCH) + .02)], .02, (x, .66, 0), lit(TIMBER, .85), Matrix.Rotation(pi / 2, 4, "Y"),
              shade=(.6, .95))
for x in (left - .005, right + .005):
    for side in (1, -1):
        reach = RUN + .03
        pile.beam((x, RIDGE + .01, 0), (x, RIDGE + .01 - reach * tan(PITCH), side * reach), (.025, .06), DARK, wobble=.006)
pile.board((right - left + .03, .04, .05), ((left + right) / 2, RIDGE + .02, 0), lit(DARK, 1.1), bevel=.012, wobble=.004)

# The chopping block with an axe bitten into it, and chips round it on the grass.
block = Vector((.37, 0, .29))
pile.lathe([(.115, 0, lit(BARK[0], .6)), (.118, .02, BARK[1]), (.108, .17, lit(BARK[2], 1.05)), (.1, .19, lit(BARK[3], 1.1)),
            (.09, .195, lit(GRAIN, .95)), (.05, .198, lit(HEART, 1.05)), (.001, .2, lit(HEART, .9))], block, sides=11)
pile.band([(.12, .03, lit(BARK[1], .8)), (.123, .1, BARK[0]), (.115, .16, lit(BARK[2], .9))], block, sides=11, smooth=True)
blade = block + Vector((-.02, .2, .01))
handle = [blade + Vector((0, .02, 0)), blade + Vector((.04, .12, .03)), blade + Vector((.08, .25, .06)), blade + Vector((.095, .31, .07))]
pile.tube(handle, [.014, .013, .012, .015], HANDLE, sides=6, flat=Vector((0, 0, 1)))
pile.slab([(-.03, -.03), (.06, -.05), (.06, .05), (-.03, .03), (-.05, 0)], .02, blade + Vector((0, .02, 0)), STEEL,
          Matrix.Rotation(-.9, 4, "Y") @ Matrix.Rotation(pi / 2, 4, "Z"), bevel=.004, shade=(.75, 1.25))
pile.nail(blade + Vector((.0, .045, 0)), (0, 1, 0), .01, IRON)
for k in range(9):
    a = pick.uniform(0, tau)
    d = pick.uniform(.15, .2)
    at = block + Vector((cos(a) * d, .004, sin(a) * d * .8))
    if at.x > .49 or at.z > .46:
        continue
    pile.slab([(-.02, -.006), (.022, -.004), (.018, .007), (-.016, .006)], .006, at, lit(GRAIN, pick.uniform(.85, 1.05)),
              Matrix.Rotation(pi / 2, 4, "X") @ Matrix.Rotation(pick.uniform(0, pi), 4, "Z"), shade=(.9, 1.05))

pile.export()
