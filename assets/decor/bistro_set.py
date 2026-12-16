from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, rgb, species

# A painted iron bistro set: a round table on a turned stem with three scrolled feet, and a folding chair at each side
# facing it, each with a seat of five flat slats, curved back rails between bowed uprights and a ring stretcher.
# Two cups of coffee on saucers and a glass jar of daisies stand on the table.
METAL = rgb(0x5f7a68)
CREAM = rgb(0xefe6d2)
COFFEE = rgb(0x6b4a2f)
JAR = rgb(0xbfd3cf)
STEM = rgb(0x5b7a3a)
DAISY = (rgb(0xe8e2d2), rgb(0xfbf8f0))
HEART = (rgb(0xd89a1a), rgb(0xf2d26a))
TOP = .65

bistro = Piece(335)
pick = bistro.random

bistro.lathe([(.29, TOP - .022, lit(METAL, .85)), (.3, TOP - .012, METAL), (.305, TOP, lit(METAL, 1.1)), (.295, TOP + .006, lit(METAL, 1.12)),
              (.001, TOP + .006, lit(METAL, 1.05))], (0, 0, 0), sides=24)
bistro.lathe([(.03, .06, METAL), (.024, .2, lit(METAL, 1.05)), (.018, .48, METAL), (.03, .58, lit(METAL, 1.1)), (.06, TOP - .03, METAL),
              (.001, TOP - .022, METAL)], (0, 0, 0), sides=8)
for k in range(3):
    a = tau * k / 3 + pi / 2
    out, side = Vector((cos(a), 0, sin(a))), Vector((-sin(a), 0, cos(a)))
    foot = [out * .01 + Vector((0, .14, 0)), out * .12 + Vector((0, .07, 0)), out * .22 + Vector((0, .02, 0)), out * .26 + Vector((0, .015, 0)),
            out * .27 + Vector((0, .04, 0)), out * .25 + Vector((0, .05, 0))]
    bistro.tube(foot, [.014, .014, .013, .012, .01, .009], METAL, sides=5, flat=side)


# A chair at `x` turned to face the table: back legs that rise into the uprights, front legs, a seat of slats, three
# curved back rails, and a ring stretcher.
def chair(x, turn):
    spin = Matrix.Rotation(turn, 4, "Y")

    def put(p):
        return Vector((x, 0, 0)) + spin @ Vector(p)

    for side in (-1, 1):
        bistro.tube([put((side * .15, 0, -.17)), put((side * .15, .42, -.14)), put((side * .145, .62, -.17)), put((side * .14, .82, -.21))],
                    [.011] * 4, METAL, sides=5)
        bistro.tube([put((side * .17, 0, .17)), put((side * .155, .2, .15)), put((side * .15, .42, .14))], [.011] * 3, METAL, sides=5)
    bistro.tube([put((.15 * cos(a), .15, .15 * sin(a))) for a in (tau * k / 12 for k in range(13))], [.007] * 13, METAL, sides=4)
    for k in range(5):
        bistro.board((.34, .016, .055), put((0, .43, .13 - k * .064)), lit(METAL, 1.04), spin, bevel=.006, wobble=.004, shade=(.9, 1.06))
    for y in (.79, .69, .59):
        z = -.14 - (y - .42) * .175
        rail = [put((s * .145, y, z - .03 * (1 - s * s))) for s in (-1, -.5, 0, .5, 1)]
        bistro.tube(rail, [.012] * 5, METAL, sides=4, flat=spin @ Vector((0, 0, 1)))


chair(-.6, pi / 2)
chair(.6, -pi / 2)

for x, z in ((-.14, .06), (.15, -.05)):
    bistro.lathe([(.045, TOP + .006, lit(CREAM, .85)), (.055, TOP + .012, CREAM), (.05, TOP + .014, CREAM), (.001, TOP + .012, CREAM)], (x, 0, z),
                 sides=10)
    bistro.lathe([(.028, TOP + .012, lit(CREAM, .85)), (.034, TOP + .07, CREAM), (.03, TOP + .072, CREAM), (.03, TOP + .064, COFFEE),
                  (.001, TOP + .064, COFFEE)], (x, 0, z), sides=10)
    bistro.tube([Vector((x + .033, TOP + .06, z)), Vector((x + .052, TOP + .052, z)), Vector((x + .05, TOP + .03, z)), Vector((x + .031, TOP + .026, z))],
                [.004] * 4, CREAM, sides=4, flat=Vector((0, 0, 1)))
jar = Vector((0, TOP + .006, .14))
bistro.lathe([(.04, 0, lit(JAR, .9)), (.045, .06, JAR), (.03, .12, lit(JAR, 1.1)), (.024, .13, JAR), (.027, .145, lit(JAR, 1.15)),
              (.001, .145, JAR)], jar, sides=10)
for k in range(5):
    a = tau * k / 5 + pick.uniform(-.3, .3)
    lean = Vector((.28 * cos(a), 1, .28 * sin(a))).normalized()
    head = jar + Vector((0, .1, 0)) + lean * pick.uniform(.14, .18)
    bistro.tube([jar + Vector((0, .1, 0)), head], [.003, .003], STEM, sides=3, part="Sway", flat=Vector((1, 0, 0)))
    bistro.flower(head, lean + Vector((0, .6, 0)), .026, DAISY, HEART, part="Sway",
                  petals=8, cup=.15, outline=species.PETAL, width=.5, detail=1)

bistro.export()
