from math import cos, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, rgb

# A long trough planter of weathered timber on four square legs: boarded sides and ends in alternating tones, a cap
# rail round the top, a lower shelf rail between the legs, and a row of lavender bushes whose flower spikes nod in the
# wind above a mound of grey-green leaves.
WOOD = rgb(0x9b7a58)
LIGHT = rgb(0xa98762)
SOIL = rgb(0x4a3426)
LEAVES = rgb(0x4f6648)
STALK = rgb(0x7d8f62)
LAVENDER = [rgb(c) for c in (0x8a72b8, 0x9a86c6, 0x7d68ad)]
LENGTH, DEPTH, BASE, TALL = 1.7, .42, .3, .3

trough = Piece(336)
pick = trough.random

for x in (-1, 1):
    for z in (-1, 1):
        trough.board((.07, BASE + TALL, .07), (x * (LENGTH - .07) / 2, (BASE + TALL) / 2, z * (DEPTH - .07) / 2), WOOD, bevel=.012, wobble=.004)
for k in range(3):
    y = BASE + .05 + k * .1
    for side in (-1, 1):
        trough.board((LENGTH - .08, .092, .025), (0, y, side * DEPTH / 2), LIGHT if k % 2 else WOOD, bevel=.006, wobble=.004, shade=(.85, 1.05))
        trough.board((.025, .092, DEPTH - .06), (side * (LENGTH / 2 - .03), y, 0), WOOD if k % 2 else LIGHT, bevel=.006, wobble=.004, shade=(.85, 1.05))
        for x in (-1, 1):
            trough.nail((x * (LENGTH / 2 - .07), y, side * (DEPTH / 2 + .013)), (0, 0, side), .006, IRON)
for side in (-1, 1):
    trough.board((LENGTH + .04, .03, .07), (0, BASE + TALL + .015, side * DEPTH / 2), lit(WOOD, 1.06), bevel=.008, wobble=.003, shade=(.9, 1.08))
    trough.board((.07, .03, DEPTH - .07), (side * LENGTH / 2, BASE + TALL + .015, 0), lit(WOOD, 1.06), bevel=.008, wobble=.003, shade=(.9, 1.08))
    trough.beam((side * (LENGTH - .07) / 2, .08, -DEPTH / 2 + .035), (side * (LENGTH - .07) / 2, .08, DEPTH / 2 - .035), (.03, .03), LIGHT, bevel=.008)
trough.beam((-LENGTH / 2 + .04, .08, 0), (LENGTH / 2 - .04, .08, 0), (.03, .03), LIGHT, bevel=.008)
soil = BASE + TALL - .02
trough.board((LENGTH - .06, .02, DEPTH - .06), (0, soil, 0), SOIL, bevel=.004, wobble=0, skip=("-y",), shade=(.8, 1))

# Six lavender bushes, each a low mound of leaves with flower spikes fanning up and out of it.
for k in range(6):
    foot = Vector((-.68 + k * .272, soil + .02, pick.uniform(-.03, .03)))
    trough.blob(foot, (.11, .04, .09), LEAVES, sides=7, rings=2, lumps=.25)
    for s in range(18):
        a = pick.uniform(0, tau)
        spread = pick.uniform(.2, .55)
        h = pick.uniform(.26, .4)
        tip = foot + Vector((cos(a) * spread * h * .6, h, sin(a) * spread * h * .6))
        along = (tip - foot).normalized()
        trough.tube([foot, tip], [.003, .003], STALK, sides=3, part="Sway", flat=Vector((1, 0, 0)))
        trough.tube([tip, tip + along * .04, tip + along * .08], [.01, .011, .004], LAVENDER[s % 3], sides=4, part="Sway", flat=Vector((1, 0, 0)))

trough.export()
