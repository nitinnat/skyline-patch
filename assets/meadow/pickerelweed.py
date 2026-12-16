from kit import GOLDEN, Detail, across, heading, rgb
from mathutils import Vector
from wild import spike, stem

# Pickerelweed: glossy heart-shaped leaves held up on long stalks from the shallows, and stout stems ending in a dense
# spike of small violet-blue flowers.
FLOWER = rgb(0x5c6ad0)
LEAF = rgb(0x4f8a46)
HEART = ((0, 0, .8), (.3, -.62, .95), (.75, -.5, 1), (1.05, 0, 1.1), (.75, .5, 1), (.3, .62, .95), (-.12, .18, .85), (-.12, -.18, .85))

plant = Detail(4621)
pick = plant.random
for k in range(7):
    out = heading(k * GOLDEN + pick.uniform(-.2, .2))
    at = out * pick.uniform(.18, .3) + Vector((0, pick.uniform(.7, 1.05), 0))
    plant.stalk([out * .02, at * .5 + out * .03, at], .045, LEAF, out)
    blade = (out + Vector((0, .9, 0))).normalized()
    plant.fan(at, blade, across(out), .34, HEART, (.35, 0, 1.08), plant.tone(LEAF, .06), cup=.25)
for top in ((.03, 1.45, .02), (-.18, 1.25, .06)):
    top = stem(plant, top, Vector((.02, 0, 0)), leaves=0, color=LEAF)
    spike(plant, Vector(top) * .74, top, 18, FLOWER, size=.09, open_=.4)

plant.export()
