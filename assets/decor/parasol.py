from math import cos, pi, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb

# A garden parasol: a cast-iron base, a honey-timber pole in two lengths joined at a brass collar, eight ribs from a
# turned crown with struts up from a runner, and a canvas canopy sagging a little between its ribs, with a sage valance
# scalloped round its edge and a finial on top. The canvas is drawn from both sides, so it reads from under the eave.
HONEY = rgb(0xb88a5a)
CANVAS = rgb(0xece3cd)
SAGE = rgb(0x86a08a)
BRASS = rgb(0xc9a25e)
RIBS, RIM, TOP, DROP = 8, 1.0, 2.12, .34

parasol = Piece(334)

parasol.lathe([(.24, 0, lit(IRON, .8)), (.25, .025, IRON), (.22, .05, lit(IRON, 1.1)), (.12, .075, IRON), (.07, .1, lit(IRON, 1.15)),
               (.05, .13, IRON), (.035, .14, lit(IRON, 1.2))], (0, 0, 0), sides=16)
parasol.tube([Vector((0, .1, 0)), Vector((0, 1.2, 0))], [.024, .024], HONEY, sides=8, flat=Vector((1, 0, 0)))
parasol.lathe([(.032, 1.18, lit(BRASS, .85)), (.032, 1.24, BRASS), (.024, 1.25, lit(BRASS, 1.1))], (0, 0, 0), sides=8)
parasol.tube([Vector((0, 1.24, 0)), Vector((0, TOP, 0))], [.022, .02], HONEY, sides=8, flat=Vector((1, 0, 0)))
parasol.lathe([(.04, 1.57, lit(HONEY, .85)), (.042, 1.63, HONEY), (.03, 1.64, lit(HONEY, 1.1))], (0, 0, 0), sides=8)
parasol.lathe([(.04, TOP - .04, lit(HONEY, .9)), (.045, TOP, HONEY), (.02, TOP + .04, lit(HONEY, 1.1)), (.03, TOP + .07, HONEY),
               (.001, TOP + .12, lit(HONEY, 1.2))], (0, 0, 0), sides=8)
parasol.tube([Vector((.02, 1.3, 0)), Vector((.08, 1.3, 0))], [.006, .006], IRON, sides=4, flat=Vector((0, 1, 0)))


def canopy(a, u):
    reach = RIM * u * (1 - .06 * sin(pi * ((a * RIBS / tau) % 1)))
    sag = .035 * u * sin(pi * ((a * RIBS / tau) % 1))
    return Vector((sin(a) * reach, TOP - DROP * u + .06 * sin(pi * u) - sag, cos(a) * reach))


# The canopy, a grid from the crown to the rim with each panel's seams along the ribs, drawn from both sides.
steps, rows = RIBS * 4, 5
vertices = [canopy(tau * j / steps, (i + .15) / (rows + .15)) for i in range(rows + 1) for j in range(steps)]
colors = [lit(mix(CANVAS, SAGE, .08 * (j // 4 % 2)), .9 + .12 * i / rows) for i in range(rows + 1) for j in range(steps)]
grid = [(i * steps + j, i * steps + (j + 1) % steps, (i + 1) * steps + (j + 1) % steps, (i + 1) * steps + j) for i in range(rows) for j in range(steps)]
for faces in (grid, [face[::-1] for face in grid]):
    parasol.surface(vertices, faces, colors, smooth=True)
for k in range(RIBS):
    a = tau * k / RIBS
    rib = [canopy(a, u) - Vector((0, .012, 0)) for u in (.05, .35, .7, 1.0)]
    parasol.tube(rib, [.008, .008, .007, .006], HONEY, sides=4)
    parasol.tube([Vector((0, 1.62, 0)), canopy(a, .45) - Vector((0, .015, 0))], [.006, .006], HONEY, sides=4)
    parasol.lathe([(.012, -.01, HONEY), (.014, .0, lit(HONEY, 1.1)), (.001, .012, HONEY)], canopy(a, 1.0) - Vector((0, .02, 0)), sides=5)

# The valance: a scalloped sage band hanging from the rim, drawn from both sides.
vertices, colors = [], []
for j in range(steps * 2):
    a = tau * j / (steps * 2)
    top = canopy(a, 1.0) * 1.0 - Vector((0, .005, 0))
    depth = .07 + .03 * abs(cos(pi * j / 2))
    vertices += [top, top - Vector((0, depth, 0))]
    colors += [lit(SAGE, 1.05), lit(SAGE, .85)]
n = steps * 2
band = [(2 * j, 2 * j + 1, 2 * ((j + 1) % n) + 1, 2 * ((j + 1) % n)) for j in range(n)]
for faces in (band, [face[::-1] for face in band]):
    parasol.surface(vertices, faces, colors)

parasol.export()
