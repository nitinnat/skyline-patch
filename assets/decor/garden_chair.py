from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A slatted teak garden chair facing the camera, its back raked, with a plump oatmeal cushion tied to it.
TEAK = rgb(0xa8784c)
APRON = rgb(0x94673f)
CUSHION = rgb(0xcdbd9c)
TIE = rgb(0xc4b494)


def back(y):
    return -.2 - .075 * y


chair = Piece(310)
pick = chair.random
rake = Matrix.Rotation(-.075, 4, "X")

for x in (-.2, .2):
    chair.beam((x, 0, .19), (x, .43, .19), (.042, .042), TEAK, bevel=.01)
    chair.beam((x, 0, back(0)), (x, .96, back(.96)), (.042, .042), TEAK, bevel=.01)
    chair.beam((x, .4, .21), (x, .4, -.235), (.036, .036), APRON, bevel=.008)
    chair.beam((x, .13, .19), (x, .13, back(.13)), (.024, .024), APRON, bevel=.006)
chair.beam((-.2, .13, 0), (.2, .13, 0), (.022, .022), APRON, bevel=.006)
for k in range(5):
    z = .168 - k * .086
    chair.board((.46, .024, .074), (0, .432, z), TEAK, bevel=.008, wobble=.006, shade=(.8, 1.1))
    for x in (-.2, .2):
        chair.nail((x, .445, z), (0, 1, 0), .006, IRON)
for y, h in ((.9, .085), (.6, .045)):
    chair.board((.44, h, .026), (0, y, back(y)), TEAK, rake, bevel=.008, wobble=.004)
for x in (-.1, 0, .1):
    chair.board((.055, .26, .018), (x, .75, back(.75)), lit(TEAK, 1.04), rake, bevel=.006, wobble=.01)

chair.box((.4, .042, .38), (0, .465, -.005), CUSHION, bevel=.016, shade=(.72, 1.04), spread=.02)
chair.box((.41, .012, .39), (0, .462, -.005), lit(CUSHION, .82), bevel=.005, spread=0)
for x in (-.1, .1):
    for z in (-.1, .09):
        chair.nail((x, .487, z), (0, 1, 0), .009, lit(CUSHION, .62))
for x in (-.17, .17):
    chair.box((.012, .05, .012), (x, .46, -.21), TIE)

chair.export()
