from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb, species

# A log pile left for wildlife: three old rounds on the ground and two across them, their bark loosening and green
# with moss, the sawn ends grey with age, a fallen branch leant against them and leaf litter in the gaps.
# Ferns come up beside it and a few toadstools at its foot.
BARK = [rgb(c) for c in (0x5a4434, 0x4e3a2c, 0x64503e, 0x564130)]
MOSS = [rgb(c) for c in (0x5f7a34, 0x6f8a3c, 0x4f6a2c)]
GRAIN = rgb(0xb9a17e)
HEART = rgb(0x8a6c4c)
LITTER = [rgb(c) for c in (0x9a6a34, 0xb0803c, 0x7a5a32, 0xa87a48)]
FERN = (rgb(0x3d6a2e), rgb(0x7aa04a))
CAP = rgb(0xb4643a)
STEM = rgb(0xe8dcc0)
SIDES, LENGTHS = 12, 5

pile = Piece(343)
pick = pile.random


# A log lying from `a` to `b`, `radius` thick: furrowed bark, mossy along its top, and at each end a sawn face of
# pale sapwood round a darker heart inside a thin rim of bark.
def log(a, b, radius):
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    across = axis.cross(Vector((0, 1, 0))).normalized()
    up = across.cross(axis)
    bark = pile.tone(pick.choice(BARK), .08)
    around = [(cos(tau * i / SIDES), sin(tau * i / SIDES)) for i in range(SIDES)]
    rings = []
    for k in range(LENGTHS):
        swell = [radius * (1 + .05 * (i % 2) + pick.uniform(-.03, .03)) for i in range(SIDES)]
        centre = a + (b - a) * (k / (LENGTHS - 1))
        rings.append([centre + swell[i] * (c * across + s * up) for i, (c, s) in enumerate(around)])
    colors = []
    for k in range(LENGTHS):
        for i, (_, s) in enumerate(around):
            furrow = lit(bark, (.72 if i % 2 else 1.08) * pick.uniform(.92, 1.08))
            colors.append(mix(furrow, pick.choice(MOSS), max(0, s) ** 2 * pick.uniform(.35, .8)))
    faces = [(k * SIDES + i, k * SIDES + (i + 1) % SIDES, (k + 1) * SIDES + (i + 1) % SIDES, (k + 1) * SIDES + i)
             for k in range(LENGTHS - 1) for i in range(SIDES)]
    pile.surface([p for ring in rings for p in ring], faces, colors, smooth=True)
    for ring, centre, facing in ((rings[0], a, -1), (rings[-1], b, 1)):
        grain = mix(GRAIN, HEART, pick.uniform(0, .2))
        heart = [centre + (p - centre) * .45 + axis * facing * .002 for p in ring]
        sap = [centre + (p - centre) * .88 + axis * facing * .002 for p in ring]
        end = [centre + axis * facing * .003] + heart + sap + ring
        shades = [lit(HEART, .75)] + [lit(HEART, 1.05)] * SIDES + [lit(grain, .95 + .1 * sin(i * 2.3)) for i in range(SIDES)] + [lit(bark, .7)] * SIDES
        fan = [(0, 1 + (i + 1) % SIDES, 1 + i) for i in range(SIDES)]
        fan += [(1 + band * SIDES + i, 1 + band * SIDES + (i + 1) % SIDES, 1 + (band + 1) * SIDES + (i + 1) % SIDES, 1 + (band + 1) * SIDES + i)[::-1]
                for band in range(2) for i in range(SIDES)]
        pile.surface(end, fan if facing < 0 else [face[::-1] for face in fan], shades, weather=False)


for x, r in ((-.27, .1), (0, .11), (.26, .095)):
    log((x + pick.uniform(-.02, .02), r, -.3), (x + pick.uniform(-.03, .03), r * pick.uniform(.95, 1.05), .28), r)
log((-.38, .29, .02), (.38, .28, -.04), .085)
log((-.3, .27, .17), (.32, .26, .2), .075)

# A fallen branch leant against the pile, a twig off it.
pile.tube([Vector((.44, .02, .25)), Vector((.25, .2, .15)), Vector((.05, .36, .08))], [.026, .022, .016], pick.choice(BARK), sides=6)
pile.tube([Vector((.25, .2, .15)), Vector((.3, .34, .22))], [.012, .006], pick.choice(BARK), sides=4)

# Leaf litter in the gaps and on the ground round it.
for k in range(26):
    a = pick.uniform(0, tau)
    d = pick.uniform(.15, .46)
    at = Vector((cos(a) * d, .005, sin(a) * d * .8))
    s = pick.uniform(.025, .04)
    pile.slab([(-s, 0), (0, -s * .45), (s, 0), (0, s * .45)], .004, at, pick.choice(LITTER),
              Matrix.Rotation(pi / 2 + pick.uniform(-.2, .2), 4, "X") @ Matrix.Rotation(pick.uniform(0, pi), 4, "Z"), shade=(.85, 1.1))

# Ferns at the back corner, their fronds arching and stirring.
for k in range(7):
    a = -1.9 + k * .45
    base = Vector((-.36 + .04 * (k % 2), .02, -.3))
    pile.leaf(base, Vector((cos(a) * .9, 1, sin(a) * .5 - .2)), pick.uniform(.2, .27), *FERN, part="Sway", outline=species.PEPPER, spokes=5,
              rings=2, width=.3, fold=.2, droop=.45)

# Toadstools at the foot of the front log.
for x, h in ((.12, .05), (.16, .035), (-.08, .042)):
    at = Vector((x, 0, .3))
    pile.lathe([(.008, 0, STEM), (.007, h, lit(STEM, 1.05))], at, sides=6)
    pile.lathe([(.006, h - .004, lit(STEM, .9)), (.026, h, lit(CAP, .8)), (.024, h + .012, CAP), (.012, h + .02, lit(CAP, 1.15)),
                (.001, h + .022, lit(CAP, 1.2))], at, sides=8)

pile.export()
