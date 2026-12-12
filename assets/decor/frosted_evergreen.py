from math import cos, sin, tau

from mathutils import Vector

from kit import Piece, lit, mix, rgb

# A dwarf fir in a clay pot tied with a red ribbon: tiers of drooping boughs, each a ragged spray of needles lighter at
# its tip and dusted with frost along its top, round a dark heart that gives the tree its shadow. Warm bulbs hang on
# the boughs, the `Lamp` the game lights at dusk, and the pale new growth on the upper tiers stirs in the wind.
CLAY = rgb(0xb8613f)
SOIL = rgb(0x4a3426)
RIBBON = rgb(0xb8302a)
BARK = rgb(0x5e4632)
NEEDLES = [rgb(c) for c in (0x2c5236, 0x2f5a3a, 0x356542, 0x2a4f38)]
UNDER = rgb(0x1c3324)
TIP = rgb(0x4f7f50)
FROST = rgb(0xeef3f6)
# A tier's radius, the height its boughs spring from and how many it has.
TIERS = [(.37, .5, 11), (.31, .68, 10), (.25, .85, 9), (.19, 1.0, 7), (.12, 1.13, 5)]

tree = Piece(314)
pick = tree.random

tree.lathe([(.12, 0, lit(CLAY, .7)), (.128, .015, CLAY), (.16, .19, lit(CLAY, 1.05)), (.175, .2, lit(CLAY, 1.12)), (.182, .215, CLAY),
            (.18, .265, lit(CLAY, 1.1)), (.166, .27, lit(CLAY, .9)), (.162, .25, lit(SOIL, .8)), (.001, .255, SOIL)], (0, 0, 0), sides=18)
tree.band([(.151, .11, lit(RIBBON, .8)), (.156, .125, RIBBON), (.161, .15, lit(RIBBON, 1.1)), (.162, .165, lit(RIBBON, .9))], (0, 0, 0),
          sides=18, smooth=True)
for side in (1, -1):
    tree.slab([(0, 0), (side * .06, .028), (side * .055, -.026)], .012, (side * .005, .14, .165), lit(RIBBON, 1.05), shade=(.85, 1.1))
    tree.tube([(side * .01, .135, .168), (side * .025, .09, .172), (side * .03, .06, .17)], [.01, .009, .006], RIBBON, sides=4,
              flat=Vector((0, 0, 1)))
tree.tube([(0, .25, 0), (.006, .42, 0), (0, 1.0, .005)], [.04, .032, .02], BARK, sides=7, flat=Vector((0, 0, 1)))

# The dark heart of the tree, inside its boughs, which alone would give its outline.
for radius, base, _ in TIERS:
    tree.lathe([(radius * .62, base - .1, lit(UNDER, .9)), (radius * .5, base - .02, UNDER), (radius * .12, base + .2, lit(NEEDLES[0], .9)),
                (.001, base + .24, NEEDLES[0])], (0, 0, 0), sides=9)


# A bough springing from the heart at `root` and running out `reach` towards `out`, drooping as it goes: a thin
# spray, ragged at its edges, frosted along its top towards the tip and dark beneath.
def bough(root, out, reach, droop, width, frost=.8):
    out = Vector((out.x, 0, out.z)).normalized()
    side = out.cross(Vector((0, 1, 0)))
    tone = pick.choice(NEEDLES)
    stations = 7
    vertices, colors, faces, axis = [], [], [], []
    for k in range(stations):
        t = k / (stations - 1)
        centre = root + out * reach * t + Vector((0, .03 * t - droop * t * t, 0))
        axis.append(centre)
        wide = width * (.3 + .75 * min(1, t * 1.6)) * (1 + (.42 if k % 2 else -.22)) * (1 - .45 * t ** 4)
        thick = .012 * (1 - t) + .003
        top = mix(lit(tone, 1 + .12 * t), TIP, .28 * t)
        frosted = mix(top, FROST, frost * .3 * t ** 2.5)
        edge = lit(top, 1 + .1 * t)
        for p, color in ((centre - side * wide, lit(edge, .92)), (centre + Vector((0, thick, 0)), frosted), (centre + side * wide, lit(edge, .95)),
                         (centre - Vector((0, thick, 0)), UNDER)):
            vertices.append(p + Vector((0, pick.uniform(-.006, .006), 0)))
            colors.append(color)
        if k:
            a, b = 4 * (k - 1), 4 * k
            middle = (axis[k - 1] + axis[k]) / 2
            for face in ((a, a + 1, b + 1, b), (a + 1, a + 2, b + 2, b + 1), (a + 2, a + 3, b + 3, b + 2), (a + 3, a, b, b + 3)):
                corners = [vertices[i] for i in face]
                outward = (corners[1] - corners[0]).cross(corners[3] - corners[0]).dot(sum(corners, Vector()) / 4 - middle) >= 0
                faces.append(face if outward else face[::-1])
    tree.surface(vertices, faces, colors, smooth=True, weather=False)
    return root + out * reach + Vector((0, .03 - droop, 0))


tips = []
for level, (radius, base, count) in enumerate(TIERS):
    spin = pick.uniform(0, tau)
    for k in range(count):
        a = spin + tau * (k + pick.uniform(-.2, .2)) / count
        out = Vector((cos(a), 0, sin(a)))
        reach = radius * pick.uniform(.88, 1.05)
        root = Vector((0, base + .07, 0)) + out * .02
        tips.append((level, a, root, bough(root, out, reach, .05 + .1 * reach, .06 + .09 * radius)))
leader = Vector((0, 1.13, 0))
for k in range(4):
    a = tau * k / 4 + .4
    bough(leader + Vector((0, .02 * k, 0)), Vector((cos(a), 0, sin(a))), .09, -.04, .045, frost=.5)
tree.lathe([(.035, 1.1, NEEDLES[2]), (.03, 1.2, lit(NEEDLES[2], 1.1)), (.012, 1.27, TIP), (.001, 1.29, mix(TIP, FROST, .5))], (0, 0, 0), sides=7)

# Warm bulbs on the boughs, the glass the game lights at dusk.
for level, a, root, tip in tips[::2]:
    at = root.lerp(tip, .72) + Vector((0, .012, 0))
    size = .016
    tree.surface([at + Vector(d) * size for d in ((1, 0, 0), (-1, 0, 0), (0, 1.3, 0), (0, -1.3, 0), (0, 0, 1), (0, 0, -1))],
                 [(0, 2, 4), (4, 2, 1), (1, 2, 5), (5, 2, 0), (4, 3, 0), (1, 3, 4), (5, 3, 1), (0, 3, 5)], [(1, 1, 1)] * 6, "Lamp")

# Pale new growth at the tips of the upper boughs, which stirs in the wind.
for level, a, root, tip in tips:
    if level < 2:
        continue
    out = Vector((cos(a), 0, sin(a)))
    for i in (-1, 0, 1):
        spray = (out + out.cross(Vector((0, 1, 0))) * .45 * i).normalized()
        tree.leaf(tip - out * .02, Vector((spray.x, .25, spray.z)), .06, lit(TIP, .9), mix(TIP, FROST, .2), part="Sway", spokes=4, rings=1,
                  width=.45, fold=.1, droop=.1)

tree.export()
