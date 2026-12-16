from kit import Detail, rgb
from wild import swords

# The pond-edge plants out of flower: a dense clump of upright green blades standing in the shallows, the pale tint
# the game lays the season's leaf colour on.
plant = Detail(4627)
swords(plant, 14, 1.3, width=.1, lean=.08, color=rgb(0x6c9a5a))

plant.export()
