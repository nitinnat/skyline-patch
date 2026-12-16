from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb, species

# A cedar nest box made to the measure cavity nesters use: a plain box on a pipe post, its round entrance high on the
# front with no perch beneath it, the roof overhanging the front and sloping back to shed rain, gaps under the eaves to
# let the air through, and a galvanised cone baffle round the post below it. Grass grows long round the foot.
CEDAR = rgb(0xa8774e)
ENDGRAIN = rgb(0xc89a6a)
ROOF = rgb(0x7d5a3c)
HOLE = rgb(0x1c130c)
STEEL = rgb(0x9aa2a8)
STONES = [rgb(c) for c in (0xa59d90, 0x978f82, 0xb3ab9e)]
GRASS = (rgb(0x4f7a3a), rgb(0x86a85a))
FLOOR, WALL, HALF, DEEP = 1.02, .3, .085, .09

box = Piece(331)
pick = box.random

for k in range(5):
    a = tau * k / 5 + .3
    box.slab([(-.06, -.045), (.055, -.05), (.07, .035), (-.045, .055)], .022, (cos(a) * .11, .011, sin(a) * .1), pick.choice(STONES),
             Matrix.Rotation(pi / 2, 4, "X") @ Matrix.Rotation(a, 4, "Z"), bevel=.006, shade=(.75, 1.05))
box.tube([Vector((0, 0, 0)), Vector((0, FLOOR, 0))], [.022, .022], lit(STEEL, .8), sides=8, flat=Vector((0, 0, 1)))

# The baffle: a wide cone of sheet steel clamped round the post, its rim rolled.
box.lathe([(.19, -.12, lit(STEEL, .9)), (.205, -.118, lit(STEEL, 1.15)), (.2, -.11, STEEL), (.024, 0, lit(STEEL, .7))], (0, .62, 0), sides=14,
          smooth=False)
for a in (0, pi):
    box.nail((.024 * cos(a), .6, .024 * sin(a)), (cos(a), 0, sin(a)), .006, IRON)

# The box: back board running past the walls to bolt to the post, two sides, the front and a floor.
box.board((2 * HALF + .04, WALL + .14, .022), (0, FLOOR + WALL / 2 + .01, -DEEP - .011), lit(CEDAR, .9), bevel=.005, wobble=.006)
for side in (-1, 1):
    box.slab([(-DEEP, 0), (DEEP, 0), (DEEP, WALL + .05), (-DEEP, WALL - .01)], .02, (side * (HALF + .01), FLOOR, 0), lit(CEDAR, 1 - .06 * side),
             Matrix.Rotation(pi / 2, 4, "Y"), bevel=.004, shade=(.8, 1.05))
box.board((2 * HALF + .04, WALL, .02), (0, FLOOR + WALL / 2, DEEP + .01), CEDAR, bevel=.005, wobble=.004, shade=(.82, 1.06))
box.board((2 * HALF, .02, 2 * DEEP), (0, FLOOR + .01, 0), lit(ENDGRAIN, .85), bevel=.004, wobble=.003)
for side in (-1, 1):
    for y in (FLOOR + .06, FLOOR + WALL - .05):
        box.nail((side * (HALF + .02), y, DEEP + .021), (0, 0, 1), .005, IRON)

# The entrance: a round hole high on the front, its sawn edge showing pale end grain round the dark inside.
door = Vector((0, FLOOR + WALL * .72, DEEP + .021))
ring = [(.032, 0, lit(HOLE, .8)), (.032, .001, lit(ENDGRAIN, .95)), (.038, .003, lit(ENDGRAIN, 1.1))]
points = [door + Vector((r * cos(tau * i / 14), r * sin(tau * i / 14), out)) for r, out, _ in ring for i in range(14)]
faces = [(k * 14 + i, k * 14 + (i + 1) % 14, (k + 1) * 14 + (i + 1) % 14, (k + 1) * 14 + i) for k in range(len(ring) - 1) for i in range(14)]
box.surface(points, faces, [color for _, _, color in ring for _ in range(14)], smooth=True, weather=False)
box.face([door + Vector((.032 * cos(tau * i / 14), .032 * sin(tau * i / 14), -.001)) for i in range(14)], [lit(HOLE, .7 + .3 * (i < 7)) for i in range(14)],
         weather=False)

# The roof: one board pitched down to the front, overhanging it, with the vent gap left beneath it at the sides.
tilt = Matrix.Rotation(.2, 4, "X")
box.board((2 * HALF + .1, .026, 2 * DEEP + .16), (0, FLOOR + WALL + .028, .035), ROOF, tilt, bevel=.006, wobble=.004, shade=(.8, 1.08))
box.board((2 * HALF + .1, .012, .03), (0, FLOOR + WALL + .006, DEEP + .118), lit(ROOF, .8), tilt, bevel=.003, wobble=.003)
for x in (-.06, .06):
    box.nail((x, FLOOR + WALL + .047, .1), (0, 1, .2), .006, IRON)

# Long grass round the post's foot, stirring in the wind.
for k in range(9):
    a = tau * k / 9 + pick.uniform(-.2, .2)
    base = Vector((cos(a) * pick.uniform(.03, .1), .02, sin(a) * pick.uniform(.03, .1)))
    box.leaf(base, Vector((cos(a) * .35, 1, sin(a) * .35)), pick.uniform(.12, .2), *GRASS, part="Sway", outline=species.PEPPER, spokes=3, rings=1,
             width=.12, fold=.1, droop=.3)

box.export()
