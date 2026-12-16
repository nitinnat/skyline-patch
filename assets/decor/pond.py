from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb, species

# A small wildlife pond: still water in a rounded, uneven basin, edged with a damp margin of earth and a ring of
# weathered stones, mossy on the shady side. Lily pads float on it, one in flower, and a frog sits on the largest with
# its throat ready to puff. Irises and two bulrushes grow from the back margin and move in the wind. The water is the
# `Water` the game ripples, and the frog's throat the `Throat` it puffs when the frog croaks.
EARTH = rgb(0x5e4c38)
WET = rgb(0x3d3226)
WATER = rgb(0x3f6b66)
STONES = [rgb(c) for c in (0x9a9386, 0xa39b8c, 0x7f786c, 0xaaa294, 0x8a8478, 0x6f6a62)]
MOSS = rgb(0x6b7d45)
PADS = [rgb(c) for c in (0x4b7a3a, 0x5a8a44, 0x4f803d)]
SKIN, BELLY, EYE = rgb(0x667a38), rgb(0xb9b27a), rgb(0xc4a33e)
IRIS = (rgb(0x3f6b35), rgb(0x8aae5c))
RUSH = rgb(0x5c6b35)
HEAD = rgb(0x6b4a2e)
WATER_Y = .035
FROG, FROG_TURN = Vector((.3, .042, .28)), -.5

pond = Piece(337)
pick = pond.random


def edge(a):
    return .72 + .08 * sin(2 * a + .6) + .05 * sin(3 * a + 1.9)


def around(a, r, y=0):
    return Vector((cos(a) * r, y, -sin(a) * r))


# The last surface made for `part`, turned by `angle` about the upright through `at`.
def turn_last(part, at, angle):
    points, faces, colors, smooth = pond.surfaces[part][-1]
    spin = Matrix.Translation(at) @ Matrix.Rotation(angle, 4, "Y") @ Matrix.Translation(-at)
    pond.surfaces[part][-1] = ([spin @ p for p in points], faces, colors, smooth)


# The water, and the margin of wet earth round it rising to the grass.
SIDES = 48
rim = [around(tau * i / SIDES, edge(tau * i / SIDES), WATER_Y) for i in range(SIDES)]
pond.surface([Vector((0, WATER_Y, 0))] + rim, [(0, 1 + i, 1 + (i + 1) % SIDES) for i in range(SIDES)], [WATER] * (SIDES + 1), "Water",
             weather=False)
rings = [(.95, .028, WET), (1.02, .04, lit(WET, 1.15)), (1.08, .036, EARTH), (1.14, .004, lit(EARTH, 1.1))]
margin, colors = [], []
for scale, y, color in rings:
    for i in range(SIDES):
        a = tau * i / SIDES
        margin.append(around(a, edge(a) * scale + pick.uniform(-.008, .008), y))
        colors.append(lit(color, pick.uniform(.9, 1.08)))
pond.surface(margin, [(k * SIDES + (i + 1) % SIDES, k * SIDES + i, (k + 1) * SIDES + i, (k + 1) * SIDES + (i + 1) % SIDES)
                      for k in range(len(rings) - 1) for i in range(SIDES)], colors, smooth=True, weather=False)

# The coping: a ring of stones of every size, two deep where the bank is steepest, moss on those at the back.
for i in range(32):
    a = tau * (i + pick.uniform(-.25, .25)) / 32
    size = pick.uniform(.065, .12)
    at = around(a, edge(a) * pick.uniform(1.04, 1.08), size * .18)
    stone = pick.choice(STONES)
    if .9 < a < 3.4 and pick.random() < .6:
        stone = mix(stone, MOSS, .5)
    pond.blob(at, (size * pick.uniform(1.1, 1.4), size * pick.uniform(.42, .58), size), stone, sides=7, rings=2, lumps=.16)
    turn_last("Body", at, pick.uniform(0, pi))
for a, size in ((1.6, .16), (2.05, .13), (5.3, .14)):
    at = around(a, edge(a) * 1.12, size * .25)
    pond.blob(at, (size * 1.3, size * .62, size), mix(pick.choice(STONES), MOSS, .3), sides=8, rings=3, lumps=.12)
    turn_last("Body", at, pick.uniform(0, pi))

# Lily pads, each a disc with its notch, its rim a little turned up, one in flower.
for x, z, r, turn, color in ((-.28, .12, .12, .4, PADS[0]), (.18, -.3, .1, 2.2, PADS[1]), (FROG.x, FROG.z, .13, 4.1, PADS[2]),
                             (-.05, -.08, .085, 1.1, PADS[1]), (-.12, .38, .09, 5.3, PADS[0])):
    centre = Vector((x, WATER_Y + .005, z))
    outline = [centre + Vector((cos(turn + .3 + (tau - .6) * k / 11) * r, .004, sin(turn + .3 + (tau - .6) * k / 11) * r)) for k in range(12)]
    pond.surface([centre] + outline, [(0, k + 2, k + 1) for k in range(11)], [lit(color, 1.1)] + [lit(color, pick.uniform(.8, .95)) for _ in outline],
                 smooth=True, weather=False)
for radius, petals, cup in ((.065, 9, .35), (.045, 7, .7)):
    pond.flower(Vector((-.28, WATER_Y + .012, .12)), Vector((0, 1, 0)), radius, (rgb(0xf0d4de), rgb(0xfdf6f8)), (rgb(0xe6c048), rgb(0xf3d86a)),
                petals=petals, cup=cup, detail=2)
pond.lathe([(.012, 0, PADS[1]), (.018, .03, lit(PADS[1], 1.1)), (.012, .055, rgb(0xe8b8c8)), (.001, .07, rgb(0xf4e2e8))],
           (.2, WATER_Y, -.27), sides=6)

# Pebbles just under and along the waterline.
for i in range(26):
    a = pick.uniform(0, tau)
    size = pick.uniform(.018, .035)
    pond.blob(around(a, edge(a) * pick.uniform(.97, 1.03), WATER_Y + .002), (size * 1.3, size * .5, size), lit(pick.choice(STONES), .85), sides=5,
              rings=2, lumps=.2)

# Irises in fans in the back margin, two of them in flower, and two bulrushes among them.
for i in range(7):
    a = 2.05 + 1.0 * i / 6 + pick.uniform(-.04, .04)
    base = around(a, edge(a) * pick.uniform(.92, 1.0), .03)
    for k in range(5):
        lean = Vector((cos(a) * .2 + (k - 2) * .16 + pick.uniform(-.06, .06), 1, -sin(a) * .2 + pick.uniform(-.1, .1)))
        pond.leaf(base, lean, pick.uniform(.3, .5) * (1 - abs(k - 2) * .12), *IRIS, part="Sway", outline=species.SEPAL, spokes=3, rings=2,
                  width=.7, droop=.1, fold=.35)
    if i in (2, 5):
        top = base + Vector((0, .58, 0))
        pond.tube([base, top], [.004, .003], IRIS[0], sides=3, part="Sway", flat=Vector((0, 0, 1)))
        pond.flower(top, Vector((cos(a) * .3, 1, -sin(a) * .3)), .075, (rgb(0x4a2f9a), rgb(0x7f62d8)), (rgb(0xe8c040), rgb(0xf4e08a)), part="Sway",
                    petals=3, cup=-.1, detail=1)
        pond.flower(top + Vector((0, .012, 0)), Vector((0, 1, 0)), .05, (rgb(0x5a3aaa), rgb(0x8a6ae0)), (rgb(0x5a3aaa), rgb(0x8a6ae0)), part="Sway",
                    petals=3, cup=.75, detail=1)
for a, tall in ((2.45, .78), (2.75, .66)):
    base = around(a, edge(a) * .93, .03)
    top = base + Vector((pick.uniform(-.02, .02), tall, pick.uniform(-.02, .02)))
    pond.tube([base, base.lerp(top, .5), top], [.006, .005, .003], RUSH, sides=4, part="Sway", flat=Vector((0, 0, 1)))
    pond.lathe([(.014, -.1, lit(HEAD, .8)), (.019, -.085, HEAD), (.019, -.025, lit(HEAD, 1.1)), (.012, -.012, HEAD), (.004, 0, RUSH)], top,
               sides=6, part="Sway")

# The frog, sitting on its pad facing out across the water, its pale throat the part that puffs.
for centre, radii, color in (((0, .028, -.005), (.042, .03, .055), SKIN), ((0, .02, .008), (.036, .022, .045), BELLY),
                             ((0, .042, .04), (.034, .022, .03), lit(SKIN, 1.08)), ((.04, .014, -.025), (.02, .014, .04), lit(SKIN, .9)),
                             ((-.04, .014, -.025), (.02, .014, .04), lit(SKIN, .9)), ((.028, .01, .045), (.01, .014, .012), SKIN),
                             ((-.028, .01, .045), (.01, .014, .012), SKIN), ((.018, .06, .045), (.012, .012, .012), EYE),
                             ((-.018, .06, .045), (.012, .012, .012), EYE), ((.02, .062, .055), (.0065, .0065, .0065), rgb(0x1c1a17)),
                             ((-.02, .062, .055), (.0065, .0065, .0065), rgb(0x1c1a17))):
    pond.blob(FROG + Vector(centre), radii, color, sides=7, rings=3, lumps=.04)
    turn_last("Body", FROG, FROG_TURN)
pond.blob(FROG + Vector((0, .024, .058)), (.016, .014, .016), rgb(0xd8cf9a), sides=7, rings=3, lumps=0, part="Throat")
turn_last("Throat", FROG, FROG_TURN)

pond.export()
