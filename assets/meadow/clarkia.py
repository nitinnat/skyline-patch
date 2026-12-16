from kit import Detail, rgb
from mathutils import Vector
from wild import basal, cup, stem

# Farewell to spring: slim leafy stems with open satiny cups of four pink petals, each blotched deeper rose at its
# heart.
PETAL = rgb(0xe07aa8)
EDGE = rgb(0xf4b8d0)
HEART = rgb(0xb02a6a)

plant = Detail(4612)
basal(plant, 4, .35, width=.12)
for top, facing in (((.03, 1.25, .03), (0, 1, .5)), ((-.22, 1.05, .05), (-.4, 1, .4)), ((.2, .95, -.04), (.4, 1, .4))):
    cup(plant, stem(plant, top, Vector((.02, 0, 0)), leaves=1), Vector(facing), 4, .22, PETAL, EDGE, HEART, depth=.45)

plant.export()
