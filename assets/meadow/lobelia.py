from kit import Detail, rgb
from wild import lobelia

# Great blue lobelia: shorter, stouter stems than the cardinal flower's, crowded with lipped blue tubes.
plant = Detail(4623)
lobelia(plant, rgb(0x4c5cc8), ((.04, 1.3, .03), (-.18, 1.1, .05), (.18, 1.0, -.04)))

plant.export()
