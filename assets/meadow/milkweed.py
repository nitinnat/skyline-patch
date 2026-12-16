from kit import Detail, rgb
from mathutils import Vector
from wild import stem, umbel

# Butterfly weed: a bushy clump of leafy stems, each crowned with a flat cluster of bright orange flowers.
FLOWER = rgb(0xf0842a)
HEART = rgb(0xf7b84a)

plant = Detail(4607)
for top, bend in (((.04, 1.25, .03), (.02, 0, 0)), ((-.22, 1.1, .04), (-.06, 0, 0)), ((.22, 1.05, -.05), (.05, 0, 0))):
    umbel(plant, stem(plant, top, Vector(bend), leaves=2), .2, 18, FLOWER, HEART)

plant.export()
