from math import cos, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb

# The Winter Keeper landmark: a tall rough-hewn standing stone, rimed pale on its shoulders, with a forged iron bracket
# leaded into its face holding a lantern whose glass the game lights at dusk, and a wreath of evergreen and berries
# hung on a peg below it.
STONE = [rgb(c) for c in (0x8f8a82, 0x9d978d, 0x837e76)]
RIME = rgb(0xe4ecf0)
LICHEN = rgb(0xa8a46a)
EDGE = rgb(0x5a636e)
NEEDLES = (rgb(0x2f4f36), rgb(0x55785a))
BERRY = rgb(0xb8282a)

lamp = Piece(57505)
pick = lamp.random

# The stone: a lathe of uneven rings, wider at the shoulders than a turned post would be, each ring's points pushed in
# and out so its faces read as split rather than sawn.
rings = [(.24, -.02), (.25, .1), (.23, .35), (.21, .65), (.19, .95), (.16, 1.15), (.11, 1.28), (.04, 1.34)]
sides = 9
vertices, colors, faces = [], [], []
for k, (r, y) in enumerate(rings):
    for i in range(sides):
        a = tau * i / sides
        push = r * pick.uniform(.86, 1.1)
        p = Vector((push * cos(a) * 1.15, y + pick.uniform(-.02, .02) * (0 < k < len(rings) - 1), push * sin(a) * .8))
        vertices.append(p)
        tone = lit(pick.choice(STONE), .85 + .25 * y / 1.34)
        if y > 1.1 and sin(a) > -.3:
            tone = mix(tone, RIME, .75 + .25 * (y - 1.1) / .24)
        elif pick.random() < .12:
            tone = mix(tone, LICHEN, .4)
        colors.append(tone)
        if k:
            n = k * sides
            faces.append((n + i, n + (i + 1) % sides, n - sides + (i + 1) % sides, n - sides + i))
faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
lamp.surface(vertices, faces, colors)

# The bracket: a scrolled iron arm from a plate on the stone's face, the lantern hung from a ring at its end.
face = .19
lamp.box((.1, .16, .02), (0, .98, face), IRON, bevel=.004, shade=(.8, 1.1))
for y in (.93, 1.03):
    lamp.nail((0, y, face + .012), (0, 0, 1), .008, EDGE)
arm = [Vector((0, .99, face + .01)), Vector((0, 1.0, face + .14)), Vector((0, .98, face + .24)), Vector((0, .93, face + .27)),
       Vector((0, .89, face + .25)), Vector((0, .9, face + .22))]
lamp.tube(arm, [.013, .012, .011, .01, .009, .008], IRON, sides=6, flat=Vector((1, 0, 0)))
lamp.tube([Vector((0, .99, face + .06)), Vector((0, .9, face + .02)), Vector((0, .86, face + .06))], [.008, .007, .006], IRON, sides=5,
          flat=Vector((1, 0, 0)))
hook = Vector((0, .98, face + .2))
lamp.tube([hook, hook - Vector((0, .06, 0))], [.005, .005], EDGE, sides=4)

# The lantern: a pierced cap, four iron posts round the glass and a footed base.
top = hook - Vector((0, .06, 0))
lamp.lathe([(.008, -.01, EDGE), (.04, -.035, IRON), (.075, -.07, lit(IRON, 1.15)), (.078, -.08, EDGE)], top, sides=4, smooth=False)
lamp.box((.1, .15, .1), top - Vector((0, .16, 0)), IRON, part="Lamp")
for x in (-1, 1):
    for z in (-1, 1):
        lamp.box((.014, .16, .014), top + Vector((x * .055, -.16, z * .055)), EDGE, bevel=.003)
lamp.box((.13, .02, .13), top - Vector((0, .245, 0)), IRON, bevel=.004, shade=(.8, 1.1))
lamp.lathe([(.05, -.255, IRON), (.03, -.275, EDGE), (.008, -.285, IRON)], top, sides=4, smooth=False)

# The wreath: a ring of needled sprigs round a twisted willow hoop, berries in threes, hung on a peg low on the stone.
peg = Vector((0, .52, .215))
lamp.tube([peg - Vector((0, 0, .03)), peg + Vector((0, .01, .02))], [.01, .008], rgb(0x6b4a2c), sides=5)
centre = peg - Vector((0, .1, -.03))
lamp.tube([centre + Vector((.085 * cos(tau * i / 16), .085 * sin(tau * i / 16), 0)) for i in range(17)], [.012] * 17, rgb(0x6b4a2c), sides=5,
          flat=Vector((0, 0, 1)))
for k in range(22):
    a = tau * k / 22
    at = centre + Vector((.085 * cos(a), .085 * sin(a), .01))
    lamp.leaf(at, Vector((-sin(a), cos(a), .3)), .075, *NEEDLES, spokes=4, rings=1, width=.7, fold=.2, droop=.05)
    lamp.leaf(at, Vector((cos(a), sin(a), .6)), .055, *NEEDLES, spokes=4, rings=1, width=.6, fold=.2, droop=.05)
for k in range(4):
    a = tau * k / 4 + .4
    for j in range(3):
        b = a + j * .12
        lamp.blob(centre + Vector((.085 * cos(b), .085 * sin(b), .03)), (.012, .012, .012), lit(BERRY, 1 - .08 * j), sides=6, rings=3, lumps=.02)

lamp.export()
