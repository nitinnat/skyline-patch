from kit import GOLDEN, Detail, across, heading, rgb
from mathutils import Vector
from wild import cup, stem

# Broadleaf arrowhead: broad arrow-shaped leaves on long stalks standing out of the shallows, and a stem with whorls of
# three-petalled white flowers round yellow hearts.
PETAL = rgb(0xf4f2ea)
EDGE = rgb(0xfdfcf6)
HEART = rgb(0xe2c23c)
LEAF = rgb(0x5a8f48)
ARROW = ((0, 0, .8), (.45, -.32, .95), (1.05, 0, 1.12), (.45, .32, .95), (-.35, .42, .85), (-.05, .08, .8), (-.05, -.08, .8), (-.35, -.42, .85))

plant = Detail(4624)
pick = plant.random
for k in range(6):
    out = heading(k * GOLDEN + pick.uniform(-.2, .2))
    at = out * pick.uniform(.2, .32) + Vector((0, pick.uniform(.75, 1.1), 0))
    plant.stalk([out * .02, at * .5 + out * .04, at], .045, LEAF, out)
    blade = (out * .4 + Vector((0, 1, 0))).normalized()
    plant.fan(at, blade, across(out), .4, ARROW, (.3, 0, 1.08), plant.tone(LEAF, .06), cup=.12)
top = stem(plant, (.04, 1.5, .02), Vector((.02, 0, 0)), leaves=0, color=LEAF)
for k, t in enumerate((.62, .8, 1)):
    for i in range(3):
        out = heading(i * 2.1 + k, .4).normalized()
        at = Vector(top) * t + out * .1
        cup(plant, at, out + Vector((0, .6, 0)), 3, .11 * (1.1 - .2 * k), PETAL, EDGE, HEART, depth=.2)

plant.export()
