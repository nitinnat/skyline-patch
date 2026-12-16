from kit import GOLDEN, Detail, across, heading, rgb
from mathutils import Vector
from wild import stem, umbel

# Common yarrow: a low mat of finely cut, ferny leaves and stiff stems carrying broad flat-topped clusters of tiny
# creamy flowers.
FLOWER = rgb(0xf2eedc)
HEART = rgb(0xe0d0a0)
LEAF = rgb(0x6a944a)
FERN = ((0, 0, .8), (.2, -.18, .95), (.35, -.05, .9), (.5, -.18, .98), (.65, -.04, .92), (.8, -.14, 1), (1, 0, 1.1), (.8, .14, 1), (.65, .04, .92), (.5, .18, .98), (.35, .05, .9), (.2, .18, .95))

plant = Detail(4615)
for k in range(7):
    out = heading(k * GOLDEN, .3).normalized()
    plant.fan(out * .03, out, across(out), .42, FERN, (.3, 0, 1.1), plant.tone(LEAF, .06), cup=.15)
for top in ((.04, 1.35, .03), (-.2, 1.15, .05)):
    umbel(plant, stem(plant, top, Vector((.02, 0, 0)), leaves=0), .24, 26, FLOWER, HEART, size=.05)

plant.export()
