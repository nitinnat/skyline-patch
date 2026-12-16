from mathutils import Matrix, Vector

from harvest import cloth, curve, ring
from kit import IRON, Piece, lit, rgb

# A hammock slung between two timber posts set on stone pads: from an iron eye in each post, ropes fan down to a
# spreader bar, and between the bars a striped cotton bed sags with a pillow at one end and a book left open in the
# middle. Everything hanging from the eyes is the `Rock` the game sets swaying in the breeze.
POST = rgb(0x8a6646)
CAP = rgb(0x6b4a2f)
PADS = [rgb(c) for c in (0xa9a49a, 0x9a958b)]
ROPE = rgb(0xd2bd92)
STRIPES = [rgb(c) for c in (0xd8664c, 0xf1e8d4, 0x3f8a86, 0xf1e8d4)]
PILLOW = rgb(0xf3ecdf)
COVER = rgb(0x3f6b8a)
PAGES = rgb(0xf2ead6)
EYE = 1.08

hammock = Piece(331)

for side in (-1, 1):
    x = side * .9
    hammock.box((.22, .06, .22), (x, .03, 0), PADS[side > 0], bevel=.015, shade=(.8, 1.05))
    hammock.board((.11, 1.16, .11), (x, .6, 0), POST, bevel=.018, skip=("-y",), wobble=.008, shade=(.75, 1.05))
    hammock.lathe([(.075, 0, CAP), (.075, .02, CAP), (.001, .065, lit(CAP, 1.15))], (x, 1.175, 0), sides=4, smooth=False)
    ring(hammock, (x - side * .075, EYE, 0), (1, 0, 0), (0, 1, 0), .022, .006, IRON, segments=10, sides=4)
    hammock.box((.03, .02, .02), (x - side * .062, EYE - .02, 0), IRON, bevel=.004)

    # The ropes and the spreader bar they meet.
    bar = side * .6
    hammock.board((.035, .035, .64), (bar, .83, 0), CAP, bevel=.01, wobble=.004, part="Rock")
    for z in (-.28, -.14, 0, .14, .28):
        hammock.tube([(x - side * .085, EYE - .02, 0), (bar, .85, z)], [.006, .006], ROPE, sides=4, part="Rock", flat=Vector((0, 0, 1)))
        hammock.tube([(bar, .85, z), (bar - side * .015, .79, z)], [.006, .006], ROPE, sides=4, part="Rock", flat=Vector((0, 0, 1)))

# The bed, sagging from bar to bar in stripes running its length, its edges cupped up.
bed = curve([(-.6, .8, 0), (-.3, .58, 0), (0, .5, 0), (.3, .58, 0), (.6, .8, 0)], 4)
half = .29
for k in range(7):
    a0 = -half + k * 2 * half / 7
    cloth(hammock, bed, (0, 0, 1), a0, a0 + 2 * half / 7, STRIPES[k % 4], thick=.012, cup=.07, half=half, part="Rock")

hammock.box((.15, .06, .3), (.4, .655, 0), PILLOW, Matrix.Rotation(-.4, 4, "Z"), bevel=.025, shade=(.85, 1.05), part="Rock")
book = Vector((-.1, .53, .04))
for side in (-1, 1):
    hammock.box((.07, .01, .1), book + Vector((side * .036, -.002 * side, 0)), COVER, part="Rock", bevel=.002)
hammock.box((.13, .01, .09), book + Vector((0, -.006, 0)), PAGES, part="Rock")

hammock.export()
