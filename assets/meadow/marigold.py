from kit import GOLDEN, Detail, across, heading, rgb, ring
from mathutils import Vector
from wild import cup, stem

# Yellow marsh marigold: a low mound of glossy round leaves, dark and scalloped, under bright buttercup-yellow cups.
PETAL = rgb(0xf2c41c)
EDGE = rgb(0xffe262)
HEART = rgb(0xd09a14)
LEAF = rgb(0x3f7a3a)

plant = Detail(4625)
pick = plant.random
for k in range(9):
    out = heading(k * GOLDEN + pick.uniform(-.2, .2))
    at = out * pick.uniform(.12, .3) + Vector((0, pick.uniform(.25, .5), 0))
    plant.stalk([out * .02, at], .04, LEAF, out)
    leaf = (out + Vector((0, .55, 0))).normalized()
    plant.fan(at, leaf, across(out), .24, ring(9, .95), (.2, 0, 1.12), plant.tone(LEAF, .06), cup=.2)
for top, facing in (((.04, .85, .03), (0, 1, .3)), ((-.22, .7, .1), (-.4, 1, .3)), ((.24, .72, -.06), (.4, 1, .2))):
    top = stem(plant, top, Vector((.03, 0, 0)), leaves=0, color=LEAF)
    cup(plant, top, Vector(facing), 6, .16, PETAL, EDGE, HEART, depth=.5)

plant.export()
