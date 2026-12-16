from math import cos, sin

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb

# A cast-stone heron on a moulded plinth, standing tall on its two legs with its neck drawn up in an S and its long
# beak pointing out over the garden, turned a little to the left. The stone is pale and weathered, mossy at the plinth's
# foot, and a clump of reeds grows at its back, swaying in the wind as the `Sway`.
PLINTH = rgb(0xa59d8c)
BIRD = rgb(0xb8b4a8)
SHADE = rgb(0xa29e92)
EYE = rgb(0x5a564e)
MOSS = rgb(0x6b7d45)
REEDS = (rgb(0x4f6b35), rgb(0x6d8a45), rgb(0x87a35a), rgb(0x5c7a3c))
STAND = .41

heron = Piece(379)
pick = heron.random

heron.box((.42, .06, .42), (0, .03, 0), PLINTH, bevel=.015, skip=("-y",), shade=(.7, 1))
heron.box((.32, .3, .32), (0, .21, 0), PLINTH, bevel=.012, skip=("-y",), shade=(.82, 1.04))
heron.box((.38, .05, .38), (0, .385, 0), lit(PLINTH, 1.05), bevel=.012, shade=(.9, 1.1))
for at, size in (((.15, .05, .16), (.07, .03, .05)), ((-.17, .02, .12), (.06, .025, .05)), ((-.14, .35, .1), (.04, .02, .03))):
    heron.blob(at, size, mix(PLINTH, MOSS, .7), sides=6, rings=2, lumps=.25)

# Turns every surface of the body made since `mark` by `spin` about the point `about`.
def spun(mark, spin, about=Vector()):
    body = heron.surfaces["Body"]
    body[mark:] = [([about + spin @ (p - about) for p in points], faces, colors, smooth) for points, faces, colors, smooth in body[mark:]]


# The bird, made facing +z about the upright through the plinth's middle and then turned on it, its body tipped tail
# down like a heron's at rest.
start = len(heron.surfaces["Body"])
heron.box((.2, .025, .12), (0, STAND + .012, .02), SHADE, bevel=.008)
for side in (-1, 1):
    heron.tube([(side * .03, STAND + .02, .03), (side * .028, STAND + .22, .01), (side * .024, STAND + .26, 0), (side * .02, STAND + .4, -.02)],
               [.009, .008, .012, .016], BIRD, sides=6,
               flat=Vector((1, 0, 0)))
body = len(heron.surfaces["Body"])
heron.blob((0, STAND + .46, -.02), (.085, .09, .19), BIRD, sides=14, rings=7, lumps=.02)
for side in (-1, 1):
    heron.blob((side * .062, STAND + .475, -.05), (.03, .072, .175), SHADE, sides=10, rings=5, lumps=.03)
heron.slab([(-.04, 0), (.04, 0), (.012, -.12), (-.012, -.12)], .014, (0, STAND + .46, -.19), SHADE, Matrix.Rotation(-1.57, 4, "X"), bevel=.004)
spun(body, Matrix.Rotation(-.35, 3, "X"), Vector((0, STAND + .46, -.02)))
neck = [(0, STAND + .5, .1), (0, STAND + .6, .15), (0, STAND + .68, .08), (0, STAND + .77, .07), (0, STAND + .84, .12)]
heron.tube(neck, [.034, .028, .024, .022, .024], BIRD, sides=7, flat=Vector((1, 0, 0)))
heron.blob((0, STAND + .855, .14), (.034, .034, .056), BIRD, sides=10, rings=5, lumps=0)
heron.tube([(0, STAND + .855, .18), (0, STAND + .84, .26), (0, STAND + .825, .33)], [.014, .008, .001], lit(SHADE, .92), sides=5,
           flat=Vector((1, 0, 0)))
heron.tube([(0, STAND + .875, .1), (0, STAND + .885, .05), (0, STAND + .87, -.01)], [.008, .005, .001], SHADE, sides=4, flat=Vector((1, 0, 0)))
for side in (-1, 1):
    heron.nail((side * .033, STAND + .865, .16), (side, 0, .3), .007, EYE)
spun(start, Matrix.Rotation(-.45, 3, "Y"))

# The reeds at its back.
for k in range(9):
    a = 2.2 + k * .16
    foot = Vector((cos(a) * .27, 0, sin(a) * .27))
    tall = .3 + pick.uniform(0, .25)
    lean = Vector((pick.uniform(-.08, .08), 0, pick.uniform(-.08, .08)))
    heron.tube([foot, foot + lean * .3 + Vector((0, tall * .5, 0)), foot + lean + Vector((0, tall, 0))], [.012, .008, .001], REEDS[k % 4], sides=3,
               part="Sway", flat=Vector((1, 0, 0)))

heron.export()
