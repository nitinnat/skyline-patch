from mathutils import Vector

from kit import Plot

# Where a meadow stops against the trail mown through it, one tile long along x with the trail towards +z: a low
# fringe of cut stubble on the trail's side, then the meadow's grass standing up behind it, longest at the back and
# leaning out over the cut a little. Light and shade only: the game paints it the colour of the season's grass.
LONG = 1.04

edge = Plot(628)
pick = edge.random
for k in range(46):
    x = -LONG / 2 + LONG * (k + pick.random()) / 46
    z = pick.uniform(-.02, .06)
    lean = Vector((pick.uniform(-.25, .25), 1, pick.uniform(-.05, .25)))
    edge.blade((x, 0, z), lean, pick.uniform(.06, .1), .012, light=pick.uniform(.82, 1), fold=.2, both=False, warm=.4)
for k in range(64):
    x = -LONG / 2 + LONG * (k + pick.random()) / 64
    back = pick.random()
    z = -.04 - .2 * back
    lean = Vector((pick.uniform(-.3, .3), 1, .35 - .3 * back + pick.uniform(-.1, .1)))
    length = .22 + .3 * back + pick.uniform(-.04, .06)
    edge.blade((x, 0, z), lean, length, .018, light=pick.uniform(.78, 1.05), droop=pick.uniform(.05, .3), arch=.08,
               fold=.3, both=False, warm=.7)
edge.export()
