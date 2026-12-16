from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# A bronze armillary sphere on a turned stone column: the meridian and the colure crossing at the poles, the equator
# with its hour marks, the two tropics and a broad ecliptic band gone green with verdigris, all tilted on the column's
# cradle like a sundial set to its latitude, with the arrow of the earth's axis through the middle.
STONE = rgb(0xa39a88)
BRONZE = rgb(0x8a6a42)
PATINA = rgb(0x7d8a6a)
MARK = rgb(0x4a3a26)
MOSS = rgb(0x6b7d45)
CRADLE = .73
CENTRE = Vector((0, CRADLE + .36, 0))
R = .24
TILT = Matrix.Rotation(.7, 3, "Z")

armillary = Piece(383)
pick = armillary.random

armillary.box((.44, .07, .44), (0, .035, 0), STONE, bevel=.015, skip=("-y",), shade=(.7, 1.02))
armillary.lathe([(.15, .07, lit(STONE, .85)), (.14, .11, STONE), (.1, .15, lit(STONE, .95)), (.085, .3, STONE), (.09, .5, lit(STONE, 1.04)),
                 (.1, .6, STONE), (.13, .65, lit(STONE, 1.08)), (.15, .69, lit(STONE, 1.1)), (.17, .69, lit(STONE, .9)), (.16, CRADLE, lit(STONE, 1.12))],
                (0, 0, 0), sides=16)
armillary.blob((.18, .075, .17), (.06, .02, .045), mix(STONE, MOSS, .7), sides=6, rings=2, lumps=.25)
armillary.lathe([(.07, CRADLE, lit(BRONZE, .8)), (.05, CRADLE + .04, BRONZE), (.014, CRADLE + .05, BRONZE), (.014, CRADLE + .13, lit(BRONZE, 1.1))],
                (0, 0, 0), sides=10)


def ring(spin, radius, thick, color, centre=Vector(), flat=False, segments=40):
    spin = TILT @ spin
    points = [CENTRE + TILT @ centre + spin @ Vector((radius * cos(tau * k / segments), 0, radius * sin(tau * k / segments))) for k in range(segments + 1)]
    normal = spin @ Vector((0, 1, 0))
    armillary.tube(points, [thick] * len(points), color, sides=3 if flat else 4, flat=normal, spread=.03)


ring(Matrix.Rotation(pi / 2, 3, "X"), R, .011, BRONZE)
ring(Matrix.Identity(3), R - .004, .01, BRONZE)
ring(Matrix.Rotation(pi / 2, 3, "Z"), R - .008, .008, BRONZE)
ring(Matrix.Rotation(.41, 3, "X"), R - .014, .017, PATINA, flat=True)
for y in (-.095, .095):
    ring(Matrix.Identity(3), (R * R - y * y) ** .5 - .005, .006, BRONZE, Vector((0, y, 0)), segments=32)
for k in range(12):
    a = tau * k / 12
    out = TILT @ Vector((cos(a), 0, sin(a)))
    armillary.nail(CENTRE + out * (R - .004 + .011), out, .006, MARK)

# The axis with its arrow head and fletching, and the sphere's hub.
axis = [CENTRE + TILT @ Vector((0, y, 0)) for y in (-.33, .33)]
armillary.tube(axis, [.006, .006], BRONZE, sides=6, flat=TILT @ Vector((1, 0, 0)))
armillary.tube([CENTRE + TILT @ Vector((0, .32, 0)), CENTRE + TILT @ Vector((0, .38, 0))], [.022, .001], lit(BRONZE, 1.1), sides=8,
               flat=TILT @ Vector((1, 0, 0)))
for turn in (0, pi / 2):
    armillary.slab([(-.025, -.035), (.025, -.035), (.012, .035), (-.012, .035)], .004, CENTRE + TILT @ Vector((0, -.3, 0)), PATINA,
                   TILT.to_4x4() @ Matrix.Rotation(turn, 4, "Y"), bevel=.001)
armillary.blob(CENTRE, (.03, .03, .03), lit(BRONZE, 1.1), sides=8, rings=3, lumps=0)
armillary.tube([Vector((0, CRADLE + .12, 0)), CENTRE + TILT @ Vector((0, -R, 0))], [.008, .008], BRONZE, sides=4, flat=Vector((0, 0, 1)))

armillary.export()
