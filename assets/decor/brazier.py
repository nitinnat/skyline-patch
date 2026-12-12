from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# A cast-iron fire bowl with a rolled rim, a riveted band and a ring handle at each side, on three broad legs that
# scroll out at the foot, standing on a hearth of flagstones. Charred logs cross in the bowl over a bed of coals, and
# the coals and flames are the `Ember` the game sets flickering and glowing brighter as the evening comes. Split logs
# wait at the hearth's edge.
IRON = rgb(0x3a3b3e)
RUST = rgb(0x6e4a34)
INSIDE = rgb(0x1f1a17)
STONES = [rgb(c) for c in (0xa39c90, 0x958f84, 0xb1aa9d, 0x8b857a)]
CHAR = rgb(0x2e241d)
BARK = rgb(0x5e4230)
GRAIN = rgb(0xdcbb8a)
COALS = [rgb(c) for c in (0x8a2410, 0xb8401a, 0x6a1a0e, 0xd8601e)]
FLAME = (rgb(0xe0441a), rgb(0xff8a2a), rgb(0xffd36a))
RIM, TOP = .29, .6

brazier = Piece(313)
pick = brazier.random

# The hearth: a round middle stone and a ring of stones round it, each its own tone, with grass between.
brazier.slab([(.13 * cos(tau * k / 7 + .2) * pick.uniform(.92, 1.06), .13 * sin(tau * k / 7 + .2) * pick.uniform(.92, 1.06)) for k in range(7)], .03,
             (0, .015, 0), pick.choice(STONES), Matrix.Rotation(pi / 2, 4, "X"), bevel=.006, shade=(.75, 1.05))
for k in range(6):
    a0, a1 = tau * k / 6 + .03, tau * (k + 1) / 6 - .03
    inner, outer = .145, .36 + pick.uniform(-.015, .01)
    outline = [(inner * cos(a0), inner * sin(a0)), (inner * cos(a1), inner * sin(a1))]
    outline += [(outer * cos(a1 - (a1 - a0) * t / 3), outer * sin(a1 - (a1 - a0) * t / 3)) for t in range(4)]
    brazier.slab(outline, .03, (0, .015 + pick.uniform(-.004, .004), 0), pick.choice(STONES), Matrix.Rotation(pi / 2, 4, "X"), bevel=.006,
                 shade=(.75, 1.05))

# The bowl, out over its rolled rim and back down inside to the coals.
brazier.lathe([(.07, .38, lit(IRON, .7)), (.15, .4, IRON), (.22, .45, lit(IRON, 1.05)), (.27, .52, lit(IRON, 1.1)),
               (RIM, TOP - .02, mix(IRON, RUST, .25)), (RIM + .012, TOP - .004, lit(IRON, 1.2)), (RIM, TOP + .008, lit(IRON, 1.25)),
               (RIM - .016, TOP - .004, lit(INSIDE, 1.2)), (.24, .53, INSIDE), (.16, .47, INSIDE), (.001, .455, INSIDE)],
              (0, 0, 0), sides=20)
brazier.band([(.248, .49, lit(IRON, .85)), (.253, .5, lit(IRON, 1.2)), (.258, .515, lit(IRON, 1.15)), (.263, .525, lit(IRON, .9))], (0, 0, 0),
             sides=16, smooth=False)
for k in range(8):
    a = tau * (k + .5) / 8
    out = Vector((cos(a), -.35, sin(a))).normalized()
    brazier.nail(Vector((.262 * cos(a), .512, .262 * sin(a))), out, .009, lit(IRON, 1.4))
for side in (1, -1):
    ring = [Vector((side * (RIM + .01 + .035 * (1 - cos(t * pi / 6))), TOP - .03 - .05 * sin(t * pi / 6), .045 * cos(t * pi / 6))) for t in range(7)]
    brazier.tube(ring, [.009] * 7, lit(IRON, 1.1), sides=5, flat=Vector((1, 0, 0)))

# Three legs, broad bars that leave the bowl's foot, bow out and curl over at the ground.
for k in range(3):
    a = tau * k / 3 + pi / 2
    out = Vector((cos(a), 0, sin(a)))
    path = [out * .12 + Vector((0, .41, 0)), out * .2 + Vector((0, .3, 0)), out * .25 + Vector((0, .17, 0)), out * .26 + Vector((0, .07, 0)),
            out * .28 + Vector((0, .035, 0)), out * .315 + Vector((0, .04, 0)), out * .325 + Vector((0, .07, 0)), out * .305 + Vector((0, .085, 0))]
    brazier.tube(path, [.024, .026, .025, .023, .02, .017, .014, .012], IRON, sides=6, flat=Vector((-sin(a), 0, cos(a))))
loop = [Vector((.218 * cos(tau * k / 18), .17, .218 * sin(tau * k / 18))) for k in range(19)]
brazier.tube(loop, [.008] * 19, lit(IRON, .95), sides=4)

# Charred logs crossed in the bowl, pale ash at their ends.
for k, turn in enumerate((.3, 1.35, 2.4)):
    along = Vector((cos(turn), 0, sin(turn)))
    lift = Vector((0, .515 + .025 * k, 0))
    brazier.tube([lift - along * .2 + Vector((0, -.02, 0)), lift, lift + along * .19 + Vector((0, -.02, 0))], [.032, .036, .03],
                 lit(CHAR, 1 + .1 * k), sides=7)

# The coals and the flames: a bed of glowing coals with a few lumps on it, and tongues of fire licking up from them,
# orange at the root and yellow at the tip. Each flame is a part of its own, named from `Flame`, which the game sets licking
# about its own foot.
brazier.blob((0, .5, 0), (.22, .025, .22), COALS[0], sides=12, rings=3, lumps=.15, part="Ember")
for k in range(10):
    a = pick.uniform(0, tau)
    d = pick.uniform(.03, .17)
    size = pick.uniform(.025, .04)
    brazier.blob((cos(a) * d, .52, sin(a) * d), (size, size * .6, size * .9), pick.choice(COALS), sides=6, rings=2, lumps=.2, part="Ember")


def flame(name, base, height, lean, width):
    base = Vector(base)
    vertices, colors, faces = [], [], []
    for k in range(7):
        t = k / 6
        middle = base + Vector((lean[0] * t * t, height * t, lean[1] * t * t))
        r = width * sin(pi * min(1, .25 + t)) ** .8 * (1 - t) ** .6 + .002
        color = mix(FLAME[0], FLAME[1], min(1, t * 2.2)) if t < .45 else mix(FLAME[1], FLAME[2], (t - .45) / .55)
        for i in range(6):
            angle = tau * (i + .5 * (k % 2)) / 6
            vertices.append(middle + Vector((r * cos(angle), 0, r * sin(angle))))
            colors.append(color)
            if k:
                a, b = k * 6 + i, k * 6 + (i + 1) % 6
                faces.append((a, b, b - 6, a - 6))
    faces.append(tuple(reversed(range(36, 42))))
    brazier.surface(vertices, faces, colors, name, smooth=True, weather=False)


flame("Flame", (0, .5, 0), .4, (.03, -.01), .085)
for k in range(7):
    a = tau * k / 7 + pick.uniform(-.3, .3)
    d = pick.uniform(.07, .13)
    flame(f"Flame{k}", (cos(a) * d, .5, sin(a) * d), pick.uniform(.16, .28), (cos(a) * .05, sin(a) * .05), pick.uniform(.05, .065))

# Split logs at the edge of the hearth, waiting their turn.
for x, y, z, turn in ((.38, .045, .3, .7), (.33, .045, .37, .75), (.36, .12, .335, .72)):
    along = Vector((cos(turn), 0, sin(turn))) * .12
    at = Vector((x, y, z))
    brazier.tube([at - along, at + along], [.042, .042], lit(BARK, pick.uniform(.9, 1.1)), sides=7)
    for end in (-1, 1):
        middle = at + along * end * 1.01
        side = along.normalized().cross(Vector((0, 1, 0)))
        disc = [middle + .038 * (cos(tau * i / 7) * side + sin(tau * i / 7) * Vector((0, 1, 0))) for i in range(7)]
        if (disc[1] - disc[0]).cross(disc[2] - disc[0]).dot(along * end) < 0:
            disc.reverse()
        brazier.face(disc, [lit(GRAIN, pick.uniform(.9, 1.05)) for _ in disc], weather=False)

brazier.export()
