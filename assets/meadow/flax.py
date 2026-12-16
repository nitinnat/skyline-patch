from kit import Detail, rgb
from mathutils import Vector
from wild import cup, stem

# Wild blue flax and baby blue eyes: a spray of wiry stems with fine needle leaves, each tipped with a flat sky-blue
# flower of five rounded petals veined darker towards a pale eye.
PETAL = rgb(0x6c98e0)
EDGE = rgb(0xa8c4f0)
EYE = rgb(0xf4f0d8)

plant = Detail(4614)
for top, facing in (((.06, 1.45, .03), (0, 1, .6)), ((-.25, 1.25, .06), (-.4, 1, .5)), ((.28, 1.2, -.03), (.45, 1, .5)), ((-.04, 1.05, .2), (0, 1, .8))):
    cup(plant, stem(plant, top, Vector((top[0] * .3, 0, 0)), leaves=0), Vector(facing), 5, .17, PETAL, EDGE, EYE, depth=.15)

plant.export()
