from kit import Detail, across, heading, rgb
from mathutils import Vector
from wild import cup, stem

# California poppy and the orange mallows: a mound of feathery blue-green leaves and slender stems holding silky
# orange cups, deeper gold at their base, and a furled bud.
PETAL = rgb(0xf2901e)
EDGE = rgb(0xf8c050)
HEART = rgb(0xe8b83a)
LEAF = rgb(0x7ea082)
FEATHER = ((0, 0, .8), (.3, -.2, .95), (.5, -.05, 1), (.7, -.22, 1), (1, 0, 1.1), (.7, .22, 1), (.5, .05, 1), (.3, .2, .95))

plant = Detail(4611)
for k in range(8):
    out = heading(k * .8, .45).normalized()
    plant.fan(out * .03, out, across(out), .4, FEATHER, (.3, 0, 1.1), plant.tone(LEAF, .06), cup=.2)
for top, facing, size in (((.04, 1.2, .04), (0, 1, .55), .26), ((-.24, 1, .03), (-.4, 1, .45), .22)):
    cup(plant, stem(plant, top, Vector((.02, 0, 0)), leaves=0, color=LEAF), Vector(facing), 4, size, PETAL, EDGE, HEART)
bud = stem(plant, (.2, .95, -.03), Vector((.03, 0, 0)), leaves=0, color=LEAF)
plant.fan(bud, Vector((0, 1, 0)), Vector((1, 0, 0)), .08, ((0, -1, .9), (1, 0, 1.1), (0, 1, .9), (-.4, 0, .8)), (0, 0, 1), PETAL)

plant.export()
