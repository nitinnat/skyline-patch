from mathutils import Vector

from harvest import cloth, curve
from kit import IRON, Piece, lit, rgb

# A folding deck chair facing the camera: an oiled beech frame of two crossed pairs of legs bolted where they cross,
# rails top, front and foot, and a striped canvas sling hanging between the top rail and the front one. A straw hat
# lies on the grass beside it and a glass of lemonade stands by its right foot.
BEECH = rgb(0xc4996a)
SHADE = rgb(0xab8257)
STRIPES = [rgb(0x35597f), rgb(0xf1e8d4)]
STRAW = rgb(0xdcbf7c)
BAND = rgb(0xb9483a)
LEMONADE = rgb(0xf3e3a2)
LEMON = rgb(0xf0cf3e)

chair = Piece(330)

for side in (-1, 1):
    x = side * .3
    chair.beam((x, 0, .36), (x, .98, -.3), (.032, .05), BEECH, bevel=.01, wobble=.006)
    chair.beam((side * .262, 0, -.36), (side * .262, .44, .3), (.032, .05), SHADE, bevel=.01, wobble=.006)
    chair.beam((side * .33, .5, .02), (side * .33, .5, .3), (.022, .035), SHADE, bevel=.008, wobble=.006)
    chair.nail((side * .318, .33, .14), (side, 0, 0), .011, IRON)
    chair.nail((side * .346, .5, .28), (side, 0, 0), .008, IRON)
chair.board((.64, .04, .04), (0, .97, -.29), BEECH, bevel=.012, wobble=.004)
chair.board((.56, .04, .04), (0, .42, .3), BEECH, bevel=.012, wobble=.004)
chair.board((.56, .035, .035), (0, .05, -.34), SHADE, bevel=.01, wobble=.004)

# The sling: canvas wrapped over the top rail, sagging into a seat and over the front rail, in stripes sewn edge to edge.
sling = curve([(0, .995, -.29), (0, .95, -.25), (0, .62, -.12), (0, .38, .1), (0, .445, .3), (0, .415, .32)], 4)
half = .27
for k in range(7):
    a0 = -half + k * 2 * half / 7
    cloth(chair, sling, (1, 0, 0), a0, a0 + 2 * half / 7, STRIPES[k % 2], thick=.01)

# A straw hat on the grass, its brim a little wavy, with a red band.
hat = Vector((-.2, .006, .28))
chair.lathe([(.13, 0, lit(STRAW, .8)), (.135, .008, STRAW), (.075, .014, lit(STRAW, 1.05)), (.072, .05, STRAW), (.06, .075, lit(STRAW, 1.08)),
             (.001, .08, lit(STRAW, 1.1))], hat, sides=14)
chair.band([(.074, .014, BAND), (.073, .032, lit(BAND, 1.08))], hat, sides=14)

# A glass of lemonade with a slice of lemon on its rim.
glass = Vector((.4, 0, .28))
chair.lathe([(.027, 0, lit(LEMONADE, .8)), (.03, .02, LEMONADE), (.032, .1, lit(LEMONADE, 1.06)), (.001, .1, lit(LEMONADE, 1.1))], glass, sides=10,
            weather=False)
chair.lathe([(.022, 0, LEMON), (.024, .006, lit(LEMON, 1.1)), (.001, .008, lit(LEMON, 1.15))], glass + Vector((.025, .094, 0)), sides=8,
            weather=False)

chair.export()
