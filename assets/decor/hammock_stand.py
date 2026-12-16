from mathutils import Matrix, Vector

from harvest import cloth, curve, ring
from kit import IRON, Piece, lit, rgb

# A hammock on its own bent-wood stand: a laminated arc rising from two feet to a hook at each end, from which ropes fan
# to a spreader bar and a cream cotton bed sags between the bars, its edges whipped with rope, a pillow at one end and a
# sage blanket thrown over the middle. Everything hanging from the hooks is the `Rock` the game sets swaying.
WOOD = rgb(0xb07c4f)
DARK = rgb(0x3a2a1e)
ROPE = rgb(0xd8c49a)
STRIPES = (rgb(0xefe6d2), rgb(0xe6dbc3))
PILLOW = rgb(0xdccfb4)
BLANKET = rgb(0x86a08a)
HOOK = 1.17

stand = Piece(379)

# The arc, laminated from strips, each a shade apart.
arc = curve([(-.94, 1.14, 0), (-.87, .75, 0), (-.7, .32, 0), (-.4, .1, 0), (0, .07, 0), (.4, .1, 0), (.7, .32, 0), (.87, .75, 0), (.94, 1.14, 0)], 4)
for z, tone in ((-.028, .92), (0, 1.04), (.028, .96)):
    stand.tube([point + Vector((0, 0, z)) for point in arc], [.02] * len(arc), lit(WOOD, tone), sides=4, flat=Vector((0, 0, 1)), spread=.02)
for x in (-.42, .42):
    stand.board((.09, .07, .78), (x, .035, 0), WOOD, bevel=.02, wobble=.004, skip=("-y",))
    for z in (-.37, .37):
        stand.box((.11, .02, .06), (x, .01, z), DARK, bevel=.006, skip=("-y",))
    stand.nail((x, .071, 0), (0, 1, 0), .012)
for side in (-1, 1):
    ring(stand, (side * .95, HOOK, 0), (1, 0, 0), (0, 1, 0), .035, .008, IRON, segments=12, sides=4)

# The ropes, the spreader bars and the bed.
for side in (-1, 1):
    bar = side * .66
    stand.board((.03, .03, .66), (bar, .86, 0), WOOD, bevel=.008, wobble=.004, part="Rock")
    for z in (-.3, -.15, 0, .15, .3):
        stand.tube([(side * .93, HOOK - .04, 0), (bar, .875, z)], [.005, .005], ROPE, sides=4, part="Rock", flat=Vector((0, 0, 1)))
bed = curve([(-.66, .86, 0), (-.36, .62, 0), (0, .54, 0), (.36, .62, 0), (.66, .86, 0)], 4)
half = .3
for k in range(8):
    a0 = -half + k * 2 * half / 8
    cloth(stand, bed, (0, 0, 1), a0, a0 + 2 * half / 8, STRIPES[k % 2], thick=.012, cup=.05, half=half, part="Rock")
for side in (-1, 1):
    stand.tube([point + Vector((0, .012, side * (half + .005))) for point in bed], [.008] * len(bed), ROPE, sides=4, part="Rock")

stand.box((.2, .08, .3), (.44, .7, 0), PILLOW, Matrix.Rotation(-.4, 4, "Z"), bevel=.035, shade=(.84, 1.04), part="Rock")
stand.box((.42, .03, .5), (-.12, .6, .02), BLANKET, Matrix.Rotation(.08, 4, "Z"), bevel=.012, shade=(.84, 1.04), part="Rock")
for k in range(3):
    stand.box((.43, .005, .01), (-.12, .617, -.16 + k * .18), lit(BLANKET, .8), Matrix.Rotation(.08, 4, "Z"), part="Rock")

stand.export()
