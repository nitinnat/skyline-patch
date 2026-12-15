from math import cos, pi, sin, sqrt

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A round teak garden table to go with the garden chair: a top of seven slats nailed to a square apron, four splayed
# legs braced by crossed stretchers, a pot of lavender in the middle and a mug of tea left out.
TEAK = rgb(0xa8784c)
APRON = rgb(0x94673f)
CLAY = rgb(0xbf6f48)
CREAM = rgb(0xefe6d2)
LEAF = (rgb(0x6f8a6a), rgb(0xa9bfa0))
STEM = rgb(0x7f9a70)
LAVENDER = [rgb(c) for c in (0x8a72b8, 0x9a86c6, 0x7d68ad)]
TOP, RADIUS, THICK = .672, .41, .03

table = Piece(319)
pick = table.random
flat = Matrix.Rotation(pi / 2, 4, "X")


def across(x):
    return sqrt(max(RADIUS * RADIUS - x * x, 0))


for k in range(7):
    x0, x1 = -RADIUS + k * .118 + .006, -RADIUS + (k + 1) * .118 - .006
    xs = [x0 + (x1 - x0) * t / 4 for t in range(5)]
    outline = [(x, -across(x)) for x in xs] + [(x, across(x)) for x in xs[::-1]]
    table.slab(outline, THICK, (0, TOP - THICK / 2 + pick.uniform(-.002, .002), 0), lit(TEAK, pick.uniform(.94, 1.06)), flat, bevel=.004, shade=(.92, 1.04))
    for z in (-.2, .2):
        table.nail(((x0 + x1) / 2, TOP + .001, z), (0, 1, 0), .006, IRON)

corners = [Vector((-.2, 0, -.2)), Vector((.2, 0, -.2)), Vector((.2, 0, .2)), Vector((-.2, 0, .2))]
for k, corner in enumerate(corners):
    table.beam(corner + Vector((0, TOP - THICK, 0)), corner * 1.2, (.045, .045), TEAK, bevel=.01, wobble=.006)
    table.beam(corner + Vector((0, TOP - THICK - .03, 0)), corners[(k + 1) % 4] + Vector((0, TOP - THICK - .03, 0)), (.03, .06), APRON, bevel=.008,
               wobble=.004)
table.beam((-.224, .2, -.224), (.224, .2, .224), (.03, .03), APRON, bevel=.007, wobble=.004)
table.beam((-.224, .215, .224), (.224, .215, -.224), (.03, .03), APRON, bevel=.007, wobble=.004)

# The lavender: a clay pot of soil with grey-green leaves at its foot and flower spikes on long stalks above them.
pot = Vector((.04, TOP, -.02))
table.pot(pot, .065, CLAY)
for k in range(7):
    a = 2 * pi * k / 7 + .4
    table.leaf(pot + Vector((0, .095, 0)), Vector((.6 * cos(a), 1, .6 * sin(a))), .06,
               *LEAF, part="Sway", outline=species.PEPPER, spokes=4, rings=1, width=.4, droop=.3)
for k in range(13):
    a = 2 * pi * k / 13 + pick.uniform(-.2, .2)
    lean = Vector((.35 * pick.uniform(.6, 1.2) * cos(a), 1, .35 * pick.uniform(.6, 1.2) * sin(a))).normalized()
    foot = pot + Vector((0, .095, 0))
    head = foot + lean * pick.uniform(.07, .1)
    table.tube([foot, head], [.003, .003], STEM, sides=3, part="Sway", flat=Vector((1, 0, 0)))
    table.tube([head, head + lean * .025, head + lean * .055], [.009, .011, .004], LAVENDER[k % 3], sides=4, part="Sway", flat=Vector((1, 0, 0)))

# A mug of tea at the chair's place.
mug = Vector((-.2, TOP, .14))
table.lathe([(.03, 0, lit(CREAM, .8)), (.034, .01, CREAM), (.036, .06, lit(CREAM, 1.05)), (.031, .062, CREAM), (.031, .05, rgb(0x6a4228)),
             (.001, .05, rgb(0x6a4228))], mug, sides=10)
table.tube([mug + Vector((-.034, .048, 0)), mug + Vector((-.058, .038, 0)), mug + Vector((-.055, .016, 0)), mug + Vector((-.034, .012, 0))],
           [.005] * 4, CREAM, sides=4, flat=Vector((0, 0, 1)))

table.export()
