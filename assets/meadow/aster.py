from kit import Detail, heading, rgb
from mathutils import Vector
from wild import head, stem

# New England aster: a leafy, branching stem crowded at its top with small daisies of fine violet rays round yellow
# discs.
RAY = rgb(0x8a5ac8)
TIP = rgb(0xb894e0)
DISC = rgb(0xf0c040)

plant = Detail(4610)
pick = plant.random
top = stem(plant, (.03, 1.5, .02), Vector((.02, 0, 0)), leaves=2)
for k in range(9):
    out = heading(k * 2.4, 0)
    at = Vector(top) + out * pick.uniform(.12, .3) + Vector((0, pick.uniform(-.28, .05), 0))
    plant.stalk([Vector(top) * .8, at], .025, rgb(0x5f8a40), out)
    head(plant, at, (out * .5 + Vector((0, 1, .4))).normalized(), 16, .13, RAY, TIP, DISC, width=.035)

plant.export()
