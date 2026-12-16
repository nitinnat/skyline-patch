from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from harvest import pumpkin
from kit import Piece, lit, rgb

# An autumn stack: a straw bale tied with twine, a big orange pumpkin on it with a smaller one on top and a white one
# beside, and at its foot a dark green squash and another orange pumpkin among a few broad leaves and a curling vine.
STRAW = rgb(0xd9b45a)
WISP = rgb(0xe8c870)
TWINE = rgb(0x9a7a3a)
VINE = rgb(0x5c6b35)
LEAVES = [rgb(c) for c in (0x587c35, 0x6b8a3a, 0x8a8a3a)]

stack = Piece(333)
pick = stack.random

bale = Vector((0, .12, -.02))
stack.box((.66, .24, .42), bale, STRAW, bevel=.045, shade=(.72, 1.05), spread=.03)
for x in (-.18, .18):
    stack.box((.018, .248, .428), bale + Vector((x, 0, 0)), TWINE, bevel=.008)
for k in range(26):
    y = pick.uniform(.03, .23)
    x = pick.uniform(-.3, .3)
    reach = pick.uniform(.05, .1)
    on_top = k % 3 == 0
    a = Vector((x, .242, pick.uniform(-.2, .16))) if on_top else Vector((x, y, .19))
    b = a + Vector((reach, pick.uniform(-.02, .02) * (not on_top), pick.uniform(-.03, .03)))
    stack.tube([a, b], [.004, .003], lit(WISP, pick.uniform(.9, 1.1)), sides=3, flat=Vector((0, 1, 0)) if not on_top else Vector((0, 0, 1)))

pumpkin(stack, (-.04, .238, -.02), .24, rgb(0xe0782a), lobes=12, rings=8)
pumpkin(stack, (-.06, .575, -.01), .15, rgb(0xf0a443), lobes=9, rings=7, lean=(-.03, .03))
pumpkin(stack, (.24, .238, .07), .1, rgb(0xefe6d2), lobes=9, rings=5, lean=(.02, -.02))
pumpkin(stack, (.28, 0, .3), .09, rgb(0x3f5a3a), lobes=7, rings=5)
pumpkin(stack, (-.3, 0, .27), .11, rgb(0xd86a22), lobes=10, rings=5, lean=(-.03, 0))

# A vine curling down off the bale, and broad lobed leaves lying on the grass.
stack.tube([(-.2, .25, .12), (-.26, .2, .2), (-.22, .14, .25), (-.28, .08, .24), (-.25, .03, .18)], [.006, .006, .005, .005, .004], VINE, sides=4,
           flat=Vector((0, 0, 1)))
for (x, z, turn), color in zip(((-.38, .1, .4), (.1, .31, 2.1), (.38, .16, 4)), LEAVES):
    outline = [(.1 * cos(a) * (1 - .3 * abs(sin(2.5 * a))), .085 * sin(a) * (1 - .3 * abs(sin(2.5 * a)))) for a in (tau * k / 20 for k in range(20))]
    stack.slab(outline, .005, (x, .008, z), lit(color, pick.uniform(.95, 1.05)), Matrix.Rotation(turn, 4, "Y") @ Matrix.Rotation(pi / 2, 4, "X"),
               shade=(.85, 1.1))

stack.export()
