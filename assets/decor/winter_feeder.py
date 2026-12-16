from math import cos, pi, sin, tan, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A winter feeding station on a timber post: an open platform of seed with a mesh floor and raised rims under a
# little shingled roof on four corner posts, and below it a wire cage of suet fixed to the post. Seed and husks lie
# scattered on the ground round the foot.
TIMBER = rgb(0x7f6247)
TRAY = rgb(0x9c7650)
ROOF = [rgb(c) for c in (0x5d6b5e, 0x67766a, 0x546256, 0x6f7e70)]
MESH = rgb(0x6e747c)
SUET = rgb(0xe6d6a8)
SEEDS = [rgb(c) for c in (0x2a201a, 0xc9a46a, 0x8a6a42, 0xd8c08a, 0x3a2a1e)]
STONES = [rgb(c) for c in (0xa59d90, 0x978f82, 0xb3ab9e)]
FLOOR, HALF, ROOM = 1.18, .19, .24

feeder = Piece(347)
pick = feeder.random

for k in range(4):
    a = tau * k / 4 + .4
    feeder.slab([(-.06, -.045), (.055, -.05), (.07, .035), (-.045, .055)], .022, (cos(a) * .1, .011, sin(a) * .09), pick.choice(STONES),
                Matrix.Rotation(pi / 2, 4, "X") @ Matrix.Rotation(a, 4, "Z"), bevel=.006, shade=(.75, 1.05))
feeder.board((.075, FLOOR, .075), (0, FLOOR / 2, 0), TIMBER, bevel=.012, skip=("-y",), wobble=.005, shade=(.75, 1.05))
for turn in range(4):
    a = turn * pi / 2
    out = Vector((cos(a), 0, sin(a)))
    feeder.beam(out * .03 + Vector((0, FLOOR - .16, 0)), out * .15 + Vector((0, FLOOR - .01, 0)), (.03, .025), lit(TIMBER, .9), wobble=.004)
for k in range(40):
    a = pick.uniform(0, tau)
    d = pick.uniform(.07, .3)
    at = Vector((cos(a) * d, .003, sin(a) * d * .7))
    s = pick.uniform(.006, .01)
    feeder.face([at + Vector((-s, 0, 0)), at + Vector((0, 0, s * .7)), at + Vector((s, 0, 0)), at + Vector((0, 0, -s * .7))], [SEEDS[k % 5]] * 4,
                weather=False)

# The platform: a frame with raised rims round a steel mesh floor heaped with mixed seed.
feeder.board((2 * HALF, .02, 2 * HALF), (0, FLOOR + .01, 0), lit(MESH, .9), bevel=.003, wobble=.002)
for side in (-1, 1):
    feeder.board((2 * HALF + .03, .045, .025), (0, FLOOR + .03, side * HALF), TRAY, bevel=.006, wobble=.004)
    feeder.board((.025, .045, 2 * HALF), (side * HALF, FLOOR + .03, 0), lit(TRAY, .95), bevel=.006, wobble=.004)
for k in range(120):
    x, z = pick.uniform(-HALF + .03, HALF - .03), pick.uniform(-HALF + .03, HALF - .03)
    heap = .025 * max(0, 1 - (x * x + z * z) / (HALF * HALF))
    at = Vector((x, FLOOR + .022 + heap, z))
    s = pick.uniform(.007, .011)
    feeder.face([at + Vector((-s, 0, 0)), at + Vector((0, 0, s * .7)), at + Vector((s, 0, 0)), at + Vector((0, 0, -s * .7))],
                [lit(SEEDS[k % 5], pick.uniform(.9, 1.1))] * 4, weather=False)

# The roof: four corner posts and two shingled slopes from a ridge running back.
for x in (-1, 1):
    for z in (-1, 1):
        feeder.board((.025, ROOM, .025), (x * (HALF - .01), FLOOR + .03 + ROOM / 2, z * (HALF - .01)), TIMBER, bevel=.005, wobble=.006)
pitch = .55
ridge = Vector((0, FLOOR + .03 + ROOM + (HALF + .05) * sin(pitch), -HALF - .06))
for side in (1, -1):
    down = Vector((side * cos(pitch), -sin(pitch), 0))
    feeder.shingles(ridge, (0, 0, 1), down, 2 * HALF + .12, HALF + .1, ROOF, .1, .07, .008, butts=True)
    for z in (-HALF - .062, HALF + .062):
        feeder.beam(ridge + Vector((0, .004, z + HALF + .06)), ridge + Vector((side * (HALF + .09), -(HALF + .09) * tan(pitch), z + HALF + .06)), (.02, .03),
                    lit(TIMBER, .9), wobble=.004)
feeder.board((.024, .03, 2 * HALF + .14), ridge + Vector((0, .02, HALF + .06)), lit(TIMBER, .8), bevel=.008, wobble=.003)

# The suet cage: a wire basket fixed to the front of the post, a pale cake of suet and seed in it.
cage = Vector((0, FLOOR - .32, .09))
feeder.board((.11, .11, .035), cage, SUET, bevel=.008, wobble=.01, shade=(.9, 1.05))
for k in range(12):
    at = cage + Vector((pick.uniform(-.045, .045), pick.uniform(-.045, .045), .019))
    feeder.face([at + Vector((-.005, 0, 0)), at + Vector((0, .004, 0)), at + Vector((.005, 0, 0)), at + Vector((0, -.004, 0))], [SEEDS[k % 5]] * 4,
                weather=False)
for k in range(5):
    t = -.06 + .03 * k
    feeder.tube([cage + Vector((t, -.064, .024)), cage + Vector((t, .064, .024))], [.0025, .0025], MESH, sides=3, flat=Vector((0, 0, 1)))
    feeder.tube([cage + Vector((-.064, t, .024)), cage + Vector((.064, t, .024))], [.0025, .0025], MESH, sides=3, flat=Vector((0, 0, 1)))
feeder.board((.13, .13, .008), cage + Vector((0, 0, -.022)), lit(MESH, .8), bevel=.002, wobble=.002)
feeder.nail(cage + Vector((0, .07, .025)), (0, 0, 1), .006, IRON)

feeder.export()
