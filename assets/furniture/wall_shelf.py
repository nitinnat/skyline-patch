from math import cos, pi, sin

from mathutils import Vector

from kit import BRASS, CREAM, DUSK, OAK, Piece, RUST, WALNUT, lit, rgb, spun

# An oak shelf fixed flat to the wall at z = 0: a board with a rounded front on two brackets sawn to a cove, a rail
# pinned under its back edge, and a brass rod between the brackets with three mugs hung on hooks. On it stand three
# lidded stoneware jars, an enamel jug and a clay pot of trailing pothos.
shelf = Piece(447_9)
Y = 1.64
W, D, DROP = .9, .2, .2

shelf.box((W, .034, D), (0, Y - .017, D / 2), OAK, bevel=.009, shade=(.9, 1.06))
shelf.box((W - .1, .07, .018), (0, Y - .069, .009), lit(OAK, .9), bevel=.005, skip=("-z",))
cove = [(0, 0), (D - .03, 0), (D - .03, -.024)]
cove += [(D - .03 - (D - .058) * sin(pi / 2 * k / 6), -.024 - (DROP - .05) * (1 - cos(pi / 2 * k / 6))) for k in range(1, 7)]
cove += [(.028, -DROP), (0, -DROP)]
for x in (-.35, .35):
    shelf.slab(cove, .032, (x, Y - .034, 0), OAK, spun(-pi / 2), bevel=.006, shade=(.86, 1.04))
    shelf.nail((x, Y + .001, D * .55), (0, 1, 0), .006, lit(OAK, .55))
    shelf.roundel([(.009, 0, BRASS), (.008, .012, lit(BRASS, 1.2)), (.004, .014, BRASS)], (x + (.016 if x < 0 else -.016), Y - .12, .1), sides=8,
                  part="Gloss", spin=spun(pi / 2 if x < 0 else -pi / 2))
shelf.tube([(-.334, Y - .12, .1), (.334, Y - .12, .1)], [.006, .006], BRASS, sides=6, part="Gloss", spread=0, flat=Vector((0, 0, 1)))
for k, color in enumerate((CREAM, RUST, DUSK)):
    shelf.hung_mug((-.2 + k * .2, Y - .124, .1), lit(color, 1.04))


# A stoneware jar standing at x on the shelf, `tall` to its shoulder and `radius` at its belly, under a turned wooden lid.
def jar(x, radius, tall, glaze):
    shelf.lathe([(radius * .78, Y, lit(glaze, .8)), (radius * .9, Y + .012, glaze), (radius, Y + tall * .55, lit(glaze, 1.06)),
                 (radius * .92, Y + tall * .86, glaze), (radius * .74, Y + tall, lit(glaze, 1.1)), (radius * .7, Y + tall, lit(glaze, .6))],
                (x, 0, D * .5), sides=16, part="Gloss")
    shelf.lathe([(radius * .76, Y + tall, lit(WALNUT, .9)), (radius * .78, Y + tall + .014, lit(WALNUT, 1.15)), (radius * .3, Y + tall + .02, WALNUT),
                 (.011, Y + tall + .026, lit(WALNUT, .9)), (.016, Y + tall + .04, lit(WALNUT, 1.2)), (.004, Y + tall + .048, WALNUT)], (x, 0, D * .5),
                sides=12)


jar(-.35, .052, .17, rgb(0xc9a77a))
jar(-.225, .058, .21, rgb(0x9fb3a3))
jar(-.1, .046, .13, rgb(0xe9e1cf))

ENAMEL = rgb(0xeee8da)
jug = Vector((.06, 0, D * .52))
shelf.lathe([(.036, Y, lit(ENAMEL, .85)), (.046, Y + .01, ENAMEL), (.05, Y + .07, lit(ENAMEL, 1.04)), (.036, Y + .13, ENAMEL), (.04, Y + .155, ENAMEL),
             (.043, Y + .16, rgb(0x5f7a94)), (.037, Y + .16, lit(ENAMEL, .7)), (.033, Y + .11, lit(ENAMEL, .5))], jug, sides=14, part="Gloss")
shelf.tube([jug + Vector((.036, Y + .15, 0)), jug + Vector((.08, Y + .14, 0)), jug + Vector((.085, Y + .08, 0)), jug + Vector((.05, Y + .05, 0))],
           [.006] * 4, ENAMEL, sides=5, part="Gloss", spread=0, flat=Vector((0, 0, 1)))

shelf.clay_pot((.3, Y, D * .6), .07, .1)
shelf.pothos((.3, Y + .09, D * .6), .2, "growing", seed=47, turn=2.2)

shelf.export()
