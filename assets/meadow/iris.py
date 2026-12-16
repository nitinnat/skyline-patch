from kit import Detail, lit, rgb
from mathutils import Vector
from wild import cup, stem, swords

# The native blue flags: a fan of stiff sword leaves at the water's edge and stems above them holding violet-blue
# flowers, three broad falls hanging out and down round three upright standards, the falls veined white and yellow at
# their throat.
FLOWER = rgb(0x6c5cc0)
THROAT = rgb(0xe8d27a)
LEAF = rgb(0x5f8f5a)

plant = Detail(4620)
swords(plant, 9, 1.25, width=.15, color=LEAF)
for top, facing in (((.05, 1.55, .03), (0, 1, .2)), ((-.22, 1.3, .05), (-.25, 1, .2))):
    top = stem(plant, top, Vector((.02, 0, 0)), leaves=0, color=LEAF)
    cup(plant, top, Vector(facing), 3, .3, FLOWER, THROAT, lit(FLOWER, .8), depth=-.55)
    cup(plant, Vector(top) + Vector((0, .06, 0)), Vector(facing), 3, .2, lit(FLOWER, 1.1), FLOWER, THROAT, depth=1.6)

plant.export()
