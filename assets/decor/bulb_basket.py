from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb, species

# A wicker basket of spring bulbs: woven in rows, each strand passing over and under its neighbours, with a rolled rim
# and a handle arching over, a linen tag tied to it. Papery bulbs sit in the soil, and tulips and daffodils rise from it
# on long stems among their strappy leaves, swaying in the wind.
WICKER = rgb(0xc79a5c)
DARK = rgb(0x8f6a3a)
SOIL = rgb(0x4a3426)
LINEN = rgb(0xe9dfc8)
TWINE = rgb(0xb59a6a)
SKIN = rgb(0xc9a27a)
LEAF = (rgb(0x3f6f35), rgb(0x79a84c))
STEM = rgb(0x4f8a3a)
TULIPS = [(rgb(a), rgb(b)) for a, b in ((0xc8303e, 0xf06070), (0xe86f90, 0xffa6be), (0x8a5ac8, 0xb79af0), (0xd8402a, 0xf8904a))]
DAFFODIL = (rgb(0xf2c93a), rgb(0xfff1b0))
TRUMPET = rgb(0xf08a24)
HEART = (rgb(0x8a5a1c), rgb(0xf0c040))
SIDES, ROWS, TOP = 22, 6, .22

basket = Piece(316)
pick = basket.random


def girth(y):
    return .19 + .07 * sin(pi / 2 * y / TOP) ** .8


# The weave: every cell its own face, lighter where a strand rides over and darker where it dives under.
for row in range(ROWS):
    y0, y1 = TOP * row / ROWS, TOP * (row + 1) / ROWS
    for i in range(SIDES):
        a0, a1 = tau * i / SIDES, tau * (i + 1) / SIDES
        over = (row + i) % 2
        tone = basket.tone(WICKER, .06)
        swell = .006 * over
        corners = [Vector((girth(y) * cos(a), y, girth(y) * sin(a))) for y, a in ((y0, a0), (y0, a1), (y1, a1), (y1, a0))]
        corners = [c + Vector((c.x, 0, c.z)).normalized() * swell for c in corners]
        shade = (.78, .78, 1.08, 1.08) if over else (1.02, 1.02, .8, .8)
        basket.surface(corners, [(0, 3, 2, 1)], [lit(tone, k) for k in shade], smooth=True)
basket.lathe([(.17, -.001, lit(DARK, .6)), (.19, .002, DARK), (.001, .004, DARK)], (0, 0, 0), sides=SIDES)
for k in range(SIDES // 2):
    a = tau * (k * 2 + .5) / SIDES
    out = Vector((cos(a), 0, sin(a)))
    basket.tube([out * (girth(0) + .004), out * (girth(TOP * .5) + .009) + Vector((0, TOP * .5, 0)), out * (girth(TOP) + .004) + Vector((0, TOP, 0))],
                [.005, .006, .005], DARK, sides=4)
basket.band([(girth(TOP) - .02, TOP - .03, lit(DARK, .5)), (girth(TOP) - .02, TOP - .005, lit(DARK, .7))], (0, 0, 0), sides=SIDES)
basket.band([(girth(TOP) - .004, TOP - .01, lit(DARK, .9)), (girth(TOP) + .012, TOP + .002, WICKER), (girth(TOP) + .006, TOP + .018, lit(WICKER, 1.15)),
             (girth(TOP) - .014, TOP + .014, lit(WICKER, .95)), (girth(TOP) - .02, TOP - .005, lit(DARK, .8))], (0, 0, 0), sides=SIDES)
basket.lathe([(girth(TOP) - .02, TOP - .012, lit(SOIL, .8)), (.12, TOP - .004, SOIL), (.001, TOP + .006, lit(SOIL, 1.1))], (0, 0, 0), sides=SIDES)

# The handle, an arch of wound cane, with a linen tag tied on by twine.
arch = [Vector((-cos(pi * t / 10) * (girth(TOP) - .005), TOP + sin(pi * t / 10) * .3, 0)) for t in range(11)]
basket.tube(arch, [.016] * 11, lit(WICKER, .95), sides=6, flat=Vector((0, 0, 1)))
knot = arch[3]
basket.tube([knot + Vector((0, .0, .012)), knot + Vector((.01, -.05, .02)), knot + Vector((.012, -.07, .022))], [.003] * 3, TWINE, sides=4,
            flat=Vector((1, 0, 0)))
basket.slab([(-.025, -.035), (.025, -.035), (.025, .02), (0, .035), (-.025, .02)], .004, knot + Vector((.014, -.105, .024)), LINEN,
            Matrix.Rotation(.25, 4, "Z") @ Matrix.Rotation(.3, 4, "Y"), shade=(.85, 1.05))

# Bulbs not yet up, half sunk in the soil, their tips just sprouting.
for x, z, lean in ((.13, .09, .2), (-.12, .11, -.25), (.04, -.15, .1)):
    at = Vector((x, TOP - .01, z))
    basket.lathe([(.001, -.005, lit(SKIN, .7)), (.032, .012, SKIN), (.036, .03, lit(SKIN, 1.1)), (.018, .06, lit(SKIN, 1.05)), (.004, .078, lit(SKIN, .9)),
                  (.001, .082, SKIN)], at, sides=8)
    basket.tube([at + Vector((0, .075, 0)), at + Vector((lean * .05, .12, 0))], [.005, .002], rgb(0x8fbf5a), sides=4, flat=Vector((0, 0, 1)))



# A tulip's goblet at `at`: six petals closed into a cup, their tips standing proud round the rim, dark at the foot.
def tulip(at, colors):
    rings = [(.012, 0), (.03, .018), (.036, .045), (.032, .07)]
    vertices, faces, shades = [], [], []
    for k, (r, y) in enumerate(rings):
        for i in range(12):
            a = tau * i / 12
            tip = .014 if k == len(rings) - 1 and i % 2 == 0 else 0
            vertices.append(at + Vector((r * cos(a), y + tip, r * sin(a))))
            shades.append(mix(colors[0], colors[1], .2 + .7 * k / (len(rings) - 1) + (.1 if i % 2 else 0)))
            if k:
                a0, b0 = k * 12 + i, k * 12 + (i + 1) % 12
                faces.append((a0, b0, b0 - 12, a0 - 12))
    vertices.append(at + Vector((0, .062, 0)))
    shades.append(lit(colors[0], .7))
    faces += [(len(vertices) - 1, 36 + (i + 1) % 12, 36 + i) for i in range(12)]
    faces.append(tuple(reversed(range(12))))
    basket.surface(vertices, faces, shades, "Sway", smooth=True, weather=False)


blooms = [(-.05, .02, .4), (.1, -.04, .35), (-.13, -.06, .32), (.03, .12, .3), (-.02, -.12, .37), (.15, .07, .28), (-.15, .09, .27), (.12, -.13, .3),
          (.06, .03, .42), (-.08, .15, .26)]
for k, (x, z, tall) in enumerate(blooms):
    base = Vector((x, TOP, z))
    head = base + Vector((pick.uniform(-.02, .02), tall, pick.uniform(-.02, .02)))
    basket.tube([base, base.lerp(head, .5) + Vector((pick.uniform(-.01, .01), 0, 0)), head], [.006, .005, .005], STEM, sides=4, part="Sway")
    turn = pick.uniform(0, tau)
    for i in (0, 1):
        a = turn + pi * i
        basket.leaf(base, Vector((cos(a) * .25, 1, sin(a) * .25)), tall * pick.uniform(.55, .75), *LEAF, part="Sway", outline=species.PEPPER,
                    spokes=4, rings=2, width=.36, fold=.2, droop=.25)
    if k % 3 == 1:
        facing = Vector((pick.uniform(-.2, .2), .55, 1)).normalized()
        basket.flower(head, facing, .055, DAFFODIL, HEART, part="Sway", petals=6, cup=.15, width=.8, detail=1)
        spin = Vector((0, 1, 0)).rotation_difference(facing).to_matrix().to_4x4()
        rings = [(.001, 0), (.012, .004), (.014, .022), (.019, .028), (.001, .026)]
        cup = [Vector((r * cos(tau * i / 8), y, r * sin(tau * i / 8))) for r, y in rings for i in range(8)]
        faces = [(k8 * 8 + i, k8 * 8 + (i + 1) % 8, (k8 - 1) * 8 + (i + 1) % 8, (k8 - 1) * 8 + i) for k8 in range(1, len(rings)) for i in range(8)]
        basket.surface([head + spin @ p for p in cup], faces, [lit(TRUMPET, .75 + .5 * (j // 8) / 4) for j in range(len(cup))], "Sway", smooth=True,
                       weather=False)
    else:
        tulip(head - Vector((0, .012, 0)), TULIPS[k % len(TULIPS)])

basket.export()
