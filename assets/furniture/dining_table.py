from math import cos, sin, tau

from mathutils import Vector

from kit import FLOOR, PINE, Piece, SAGE, lit, rgb, species

# A pine farmhouse table two tiles long: a top of four planks pinned between breadboard ends, a deep apron, four turned
# legs with beads and a square block where they meet the apron, a linen runner with fringed ends, and a stoneware jug
# of garden flowers in its middle.
table = Piece(408_11)
TOP = .8
W, D = 1.8, .86
JUG = rgb(0xe8e1d0)
LEAF = (rgb(0x3e6d2f), rgb(0x79a84c))
BLOOMS = [((rgb(0xf1d26a), rgb(0xfbeeb0)), (rgb(0xb06a2a), rgb(0xe0a040))), ((rgb(0xf5f0e4), rgb(0xffffff)), (rgb(0xd9a43a), rgb(0xf4d06a))),
          ((rgb(0xe6a07a), rgb(0xf8d0b8)), (rgb(0x8a4a2a), rgb(0xd08a4a)))]

for k in range(4):
    table.box((W - .2, .045, D / 4 - .008), (0, TOP - .022, -D / 2 + D / 8 + k * D / 4), lit(PINE, 1 + .05 * ((k * 5) % 4 - 1.5) / 1.5),
              bevel=.007, spread=.03, shade=(.9, 1.06))
for side in (-1, 1):
    table.box((.1, .05, D), (side * (W / 2 - .05), TOP - .024, 0), lit(PINE, .94), bevel=.009, spread=.02)
    for z in (-.3, -.1, .1, .3):
        table.nail((side * (W / 2 - .05), TOP + .002, z), (0, 1, 0), .007, lit(PINE, .5))
for z in (-1, 1):
    table.box((W - .3, .12, .03), (0, TOP - .105, z * (D / 2 - .09)), lit(PINE, .86), bevel=.008, shade=(.85, 1))
for x in (-1, 1):
    table.box((.03, .12, D - .2), (x * (W / 2 - .15), TOP - .105, 0), lit(PINE, .86), bevel=.008, shade=(.85, 1))
for x in (-1, 1):
    for z in (-1, 1):
        at = (x * (W / 2 - .15), 0, z * (D / 2 - .09))
        table.box((.075, .15, .075), (at[0], TOP - .12, at[2]), lit(PINE, .9), bevel=.01)
        table.lathe([(.03, FLOOR - .01, lit(PINE, .8)), (.034, FLOOR + .02, PINE), (.028, .1, lit(PINE, .92)), (.032, .16, PINE), (.046, .26, lit(PINE, 1.05)),
                     (.03, .36, PINE), (.038, .4, lit(PINE, 1.08)), (.03, .44, PINE), (.036, .5, PINE), (.042, .56, lit(PINE, 1.05)),
                     (.03, .6, lit(PINE, .9)), (.036, TOP - .2, PINE), (.037, TOP - .19, PINE)], at, sides=10)

linen = rgb(0xdcd3bf)
table.box((1.36, .005, .3), (0, TOP + .0025, 0), linen, skip=("-y",), spread=.02)
for side in (-1, 1):
    table.box((1.36, .006, .02), (0, TOP + .003, side * .13), lit(SAGE, .9), skip=("-y",), spread=0)
    for k in range(13):
        table.box((.04, .003, .01), (side * .7, TOP + .0015, -.13 + k * .0217), lit(linen, .92), spread=.03)

table.lathe([(.05, TOP, lit(JUG, .8)), (.07, TOP + .04, JUG), (.075, TOP + .1, lit(JUG, 1.05)), (.055, TOP + .17, JUG), (.042, TOP + .2, JUG),
             (.05, TOP + .22, lit(JUG, 1.08)), (.044, TOP + .222, lit(JUG, .7)), (.04, TOP + .21, rgb(0x3a3022))], (0, 0, 0), sides=16, part="Gloss")
table.band([(.0705, TOP + .085, rgb(0x6f8fa8)), (.073, TOP + .1, rgb(0x6f8fa8))], (0, 0, 0), sides=16, part="Gloss")
table.tube([(-.05, TOP + .2, 0), (-.1, TOP + .19, 0), (-.105, TOP + .1, 0), (-.07, TOP + .06, 0)], [.009] * 4, JUG, sides=5, part="Gloss",
           flat=Vector((0, 0, 1)))
mouth = Vector((0, TOP + .21, 0))
for k in range(13):
    a = tau * k / 13 * 2.4
    lean = .06 + .05 * (k % 3)
    head = mouth + Vector((cos(a) * lean, .11 + .03 * ((k * 2) % 3) - .03 * lean / .16, sin(a) * lean))
    table.tube([mouth + Vector((cos(a) * .012, -.05, sin(a) * .012)), mouth.lerp(head, .5) + Vector((0, .015, 0)), head], [.004, .0035, .003],
               rgb(0x5b7a3c), sides=4)
    petal, heart = BLOOMS[k % 3]
    table.flower(head, Vector((cos(a) * lean * 4, 1, sin(a) * lean * 4)), .045 + .01 * (k % 2), petal, heart, petals=5 + k % 3, cup=.3, detail=1)
for k in range(10):
    a = tau * k / 10 + .1
    table.leaf(mouth + Vector((cos(a) * .03, .01, sin(a) * .03)), Vector((cos(a), .5 + .4 * (k % 2), sin(a))), .1, *LEAF, outline=species.PEPPER,
               spokes=4, rings=1, width=.7, droop=.3)

table.export()
