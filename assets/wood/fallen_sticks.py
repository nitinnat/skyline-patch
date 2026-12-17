from math import cos, sin

from mathutils import Vector

from kit import Piece, rgb
from sticks import litter, stick

# Sticks a gale night brought down, lying in the grass under the edge of the trees: a snapped limb with its side
# shoots and a few green leaves still on them, a second branch across it, and a scatter of thinner sticks round them,
# with leaves torn off in the wind.
LEAVES = (rgb(0x4f7a2e), rgb(0x8cb054))

fallen = Piece(71701)
pick = fallen.random

limb = stick(fallen, (-.42, .045, .14), (.43, .04, -.16), .046, bend=.05, twigs=4)
stick(fallen, (-.3, .06, -.22), (.28, .035, .24), .032, bend=.04, twigs=2)
for k in range(7):
    a = pick.uniform(-1.4, 1.4) + (k % 2) * 1.6
    length = pick.uniform(.26, .44)
    middle = Vector((pick.uniform(-.22, .22), 0, pick.uniform(-.2, .22)))
    half = Vector((cos(a), 0, sin(a))) * length / 2
    r = pick.uniform(.016, .024)
    lift = .025 if k % 3 == 0 else 0
    stick(fallen, middle - half + Vector((0, r + lift, 0)), middle + half + Vector((0, r, 0)), r, bend=.02,
          twigs=1 if k % 2 else 0, snapped=k % 3 != 1)
for at in limb[2:]:
    for _ in range(2):
        fallen.leaf(at + Vector((0, .02, 0)), Vector((pick.uniform(-1, 1), .25, pick.uniform(-1, 1))), pick.uniform(.07, .1),
                    *LEAVES, spokes=3, rings=1, width=.45, droop=.15)
litter(fallen, 14, .44)

fallen.export()
