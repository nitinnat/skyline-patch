from mathutils import Vector

from kit import Piece
from sticks import lash, litter, stick

# A rustic bench of gale wood, two tiles long: a seat of three stout poles laid side by side on two cross bearers,
# each bearer on a pair of splayed branch legs, a back rail of a crooked branch on three short uprights, and twine
# lashing every joint.
SEAT, HALF, BACK = .42, .84, -.2

bench = Piece(71704)
pick = bench.random

for x in (-HALF + .08, HALF - .08):
    out = .06 if x > 0 else -.06
    for z in (.14, -.16):
        stick(bench, (x + out, -.02, z * 1.35), (x, SEAT - .05, z), .03, bend=.01, twigs=0)
    stick(bench, (x, SEAT - .045, .2), (x, SEAT - .04, -.22), .032, bend=.006, twigs=0)
    stick(bench, (x - .04, .14, .15), (x + .04, .16, -.15), .016, bend=.01, twigs=0, snapped=False)
    lash(bench, (x, SEAT - .045, .14), (0, 0, 1), .032)
for z in (.11, 0, -.11):
    stick(bench, (-HALF, SEAT, z), (HALF, SEAT + pick.uniform(-.006, .006), z), .045 - abs(z) * .05, bend=.012, twigs=0)
for x in (-HALF + .1, 0, HALF - .1):
    stick(bench, (x, SEAT - .02, BACK), (x + pick.uniform(-.02, .02), .84, BACK - .06), .022, bend=.01, twigs=0)
stick(bench, (-HALF - .04, .82, BACK - .055), (HALF + .04, .83, BACK - .06), .03, bend=.03, twigs=2)
for x in (-HALF + .1, 0, HALF - .1):
    lash(bench, (x, .82, BACK - .058), (1, 0, 0), .03)
litter(bench, 8, .7, depth=.4)

bench.export()
