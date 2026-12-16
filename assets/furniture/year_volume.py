from kit import BRASS, Piece, lit, rgb

# One year's book from the garden's year shelf (`year_shelf.py`), standing at the origin with its spine at z = 0:
# boards and a rounded spine in a cloth drawn in greys the game tints for the year, four raised bands and gilt rules
# across the spine, the page block pale at its top and fore-edge, and a dark leather `Label` on the spine the game
# letters with the year.
volume = Piece(656_1)
THICK, TALL, DEEP = .068, .29, .2
CLOTH = (.9, .9, .9)
PAGE = rgb(0xefe6d2)
BOARD = .006

for side in (-1, 1):
    volume.box((BOARD, TALL, DEEP - .006), (side * (THICK / 2 - BOARD / 2), TALL / 2, -DEEP / 2 - .003), CLOTH, bevel=.002, shade=(.82, 1),
               part="Cloth")
volume.box((THICK - 2 * BOARD, TALL - .014, DEEP - .016), (0, TALL / 2, -DEEP / 2 - .006), PAGE, bevel=.002, shade=(.86, 1))
volume.lathe([(THICK / 2 - .002, -.003, lit(CLOTH, .82)), (THICK / 2, .004, CLOTH), (THICK / 2, TALL - .004, lit(CLOTH, 1.02)),
              (THICK / 2 - .002, TALL + .001, lit(CLOTH, .9))], (0, 0, -THICK / 2 + .008), sides=12, part="Cloth")

BANDS = (.045, .1, .215, .26)
for y in BANDS:
    volume.box((THICK + .002, .012, .012), (0, y, .006), lit(CLOTH, .86), bevel=.004, part="Cloth")
for y in (.022, TALL - .022):
    volume.box((THICK * .82, .004, .004), (0, y, .0105), BRASS, spread=0, part="Gloss")
for y in (BANDS[1] + .012, BANDS[2] - .012):
    volume.box((THICK * .7, .0025, .004), (0, y, .0105), lit(BRASS, 1.1), spread=0, part="Gloss")
volume.box((THICK * .74, BANDS[2] - BANDS[1] - .036, .004), (0, (BANDS[1] + BANDS[2]) / 2, .0105), rgb(0x3b2a22), spread=0,
           skip=("-z",), part="Label")

volume.export()
