from kit import GOLDEN, Detail, across, heading, rgb
from mathutils import Vector
from wild import LANCE, stem, umbel

# Showy milkweed: a stout stem of broad grey-green leaves in pairs, topped by round clusters of starry pink flowers.
FLOWER = rgb(0xd88aac)
HEART = rgb(0xf2d4dc)
LEAF = rgb(0x7a9a6c)

plant = Detail(4608)
top = stem(plant, (.03, 1.45, .02), Vector((.02, 0, 0)), leaves=0, color=LEAF)
for k in range(4):
    for side in (0, 3.14):
        out = heading(k * GOLDEN + side, .25).normalized()
        plant.fan(Vector(top) * (.25 + .17 * k), out, across(out), .34 - .04 * k, LANCE, (.4, 0, 1.08), plant.tone(LEAF, .05), cup=.15)
umbel(plant, top, .2, 16, FLOWER, HEART, size=.07)
umbel(plant, Vector(top) * .8 + Vector((.16, 0, .06)), .14, 10, FLOWER, HEART, size=.06)

plant.export()
