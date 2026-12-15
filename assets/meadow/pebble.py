from kit import Detail, rgb

# A few flattened, weathered stones half sunk in the soil, one large and two small, the large one flecked with lichen.
GREYS = [rgb(0xb3ac9e), rgb(0x9c968a), rgb(0xc2b8a3)]

pebble = Detail(4453)
pebble.stone((-.04, 0, .02), .2, .14, GREYS[0], sides=8, lichen=.5)
pebble.stone((.24, 0, -.12), .11, .08, GREYS[1])
pebble.stone((-.2, 0, -.2), .09, .06, GREYS[2], sides=6)

pebble.export()
