from kit import Detail, rgb
from wild import lobelia

# Cardinal flower: leafy stems from a rosette of lance leaves, each ending in a tall spike of scarlet lipped tubes.
plant = Detail(4622)
lobelia(plant, rgb(0xcc1f2c), ((.04, 1.6, .03), (-.2, 1.35, .05), (.2, 1.2, -.04)))

plant.export()
