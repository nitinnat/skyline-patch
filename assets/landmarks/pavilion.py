import os
from math import cos, pi, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb

# The Garden Year's landmark: a timber pavilion on a 3 by 3 tile footprint, built in four stages, one for each season
# whose project is claimed. 1: stone pads, sills and a plank deck with a step, and the posts stacked ready on it. 2:
# four posts with knee braces carrying the top plates. 3: a shingled gable roof on rafters, its gables boarded. 4:
# rails round three sides, a bench at the back, a lantern under the ridge and a climbing rose on each front post.
STAGE = int(os.environ["PAVILION_STAGE"])
STONES = [rgb(c) for c in (0xa9a49a, 0x9a958b, 0xb6b0a4, 0x8e897f)]
MOSS = rgb(0x6b7d45)
TIMBER = rgb(0x9a6d44)
DARK = rgb(0x6b4a2c)
DECK = [rgb(c) for c in (0xb08458, 0xa57a4f, 0xbb8e60)]
GABLE = rgb(0xe8dcc2)
SHINGLES = [rgb(c) for c in (0x6f7f62, 0x667659, 0x78886a, 0x5f6e54)]
ROSE = (rgb(0x9e2f40), rgb(0xd9586a))
HEART = (rgb(0xd89a1a), rgb(0xf4c64f))
LEAF = (rgb(0x355a2e), rgb(0x6f9850))
HALF, POST, FLOOR, PLATE = 1.1, 1.08, .22, 2.18
EAVE, RUN, PITCH = PLATE + .1, 1.42, .6
RIDGE = EAVE + RUN * sin(PITCH) / cos(PITCH)

pavilion = Piece(57507)
pick = pavilion.random
CORNERS = [(x, z) for x in (-POST, POST) for z in (-POST, POST)]


def footings():
    for x, z in CORNERS + [(0, -POST), (0, POST), (-POST, 0), (POST, 0)]:
        color = mix(pick.choice(STONES), MOSS, pick.uniform(0, .25))
        pavilion.box((.26, .12, .26), (x, .06, z), color, bevel=.03, shade=(.7, 1.05))
    for z in (-POST, 0, POST):
        pavilion.board((2 * HALF + .04, .09, .1), (0, .165, z), DARK, bevel=.012, wobble=.004)
    boards = 15
    for k in range(boards):
        x = -HALF + (k + .5) * 2 * HALF / boards
        pavilion.board((2 * HALF / boards - .012, .035, 2 * HALF + .06), (x, FLOOR - .015, 0), pick.choice(DECK), bevel=.008,
                       wobble=.004, shade=(.8, 1.04))
        for z in (-POST, 0, POST):
            pavilion.nail((x, FLOOR + .003, z), (0, 1, 0), .006)
    for k, (y, z) in enumerate(((.13, HALF + .12), (.06, HALF + .27))):
        pavilion.board((1.1 - .1 * k, .04, .15), (0, y, z), pick.choice(DECK), bevel=.01, wobble=.006)
        for x in (-.5 + .05 * k, .5 - .05 * k):
            pavilion.box((.06, y, .06), (x, y / 2, z), DARK, spread=.04)


def stacked():
    for k in range(3):
        pavilion.beam((-.7, FLOOR + .05 + .09 * (k == 2), -.35 + .11 * k - .055 * (k == 2)),
                      (.75, FLOOR + .05 + .09 * (k == 2), -.3 + .11 * k - .055 * (k == 2)), (.09, .09), TIMBER, wobble=.005)
    pavilion.box((.5, .12, .3), (.55, FLOOR + .06, .45), lit(DARK, 1.1), bevel=.02)
    pavilion.tube([(.4, FLOOR + .13, .45), (.72, FLOOR + .13, .45)], [.016, .016], IRON, sides=5, flat=Vector((0, 0, 1)))


def frame():
    for x, z in CORNERS:
        pavilion.board((.12, PLATE - FLOOR, .12), (x, (PLATE + FLOOR) / 2, z), TIMBER, bevel=.02, wobble=.004, shade=(.75, 1.05))
        for dx, dz in ((-x, 0), (0, -z)):
            reach = .46
            a = Vector((x, PLATE - .5, z))
            b = Vector((x + reach * (dx > 0) - reach * (dx < 0), PLATE - .06, z + reach * (dz > 0) - reach * (dz < 0)))
            pavilion.beam(a, b, (.06, .06), DARK, wobble=.003)
    for z in (-POST, POST):
        pavilion.board((2 * POST + .3, .14, .13), (0, PLATE + .07, z), DARK, bevel=.02, wobble=.003)
    for x in (-POST, POST):
        pavilion.board((.13, .12, 2 * POST + .26), (x, PLATE + .06, 0), TIMBER, bevel=.02, wobble=.003)
        for z in (-POST, POST):
            pavilion.nail((x, PLATE + .03, z + .07 * (1 if z > 0 else -1)), (0, 0, 1 if z > 0 else -1), .012)


def roof():
    for k in range(5):
        z = -POST - .1 + k * (2 * POST + .2) / 4
        for side in (1, -1):
            pavilion.beam((0, RIDGE - .04, z), (side * (RUN - .05), EAVE - .02, z), (.07, .05), DARK, wobble=.002)
    pavilion.roof((0, RIDGE, -HALF - .3), (0, 0, 1), 2 * HALF + .6, RUN, PITCH, SHINGLES, DARK, widths=(.26, .26), exposure=.21,
                  fascia=.12, butts=True)
    for z, face in ((-HALF - .24, -1), (HALF + .24, 1)):
        span = RUN - .12
        pavilion.slab([(-span, 0), (span, 0), (0, span * sin(PITCH) / cos(PITCH))], .03, (0, EAVE + .03, z), GABLE, shade=(.82, 1.02))
        for k in range(-6, 7):
            x = k * span / 6.5
            top = EAVE + .03 + (span - abs(x)) * sin(PITCH) / cos(PITCH)
            pavilion.box((.012, top - EAVE - .06, .006), (x, (top + EAVE) / 2, z + face * .017), lit(GABLE, .78), spread=0, weather=False)
        sun = Vector((0, EAVE + .42, z + face * .02))
        rim = [sun + Vector((.11 * cos(a), .11 * sin(a), 0)) for a in (tau * i / 14 for i in range(15))]
        pavilion.tube(rim, [.014] * len(rim), DARK, sides=5, flat=Vector((0, 0, 1)))
        for i in range(6):
            a = pi * i / 6 + pi / 12
            pavilion.tube([sun, sun + Vector((.1 * cos(a), .1 * sin(a), 0))], [.01, .008], DARK, sides=4, flat=Vector((0, 0, 1)))


def finish():
    rail, low = .95, .42
    for (x0, z0), (x1, z1) in (((-POST, -POST), (POST, -POST)), ((-POST, -POST), (-POST, POST)), ((POST, -POST), (POST, POST))):
        for y, size in ((rail, (.1, .05)), (low, (.06, .05))):
            pavilion.beam((x0, y, z0), (x1, y, z1), size, TIMBER, wobble=.003)
        for k in range(1, 12):
            t = k / 12
            x, z = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
            pavilion.box((.035, rail - FLOOR - .02, .035), (x, (rail + FLOOR) / 2, z), lit(TIMBER, pick.uniform(.9, 1.05)), spread=.03)

    # The bench along the back rail, on three legs, with a cushion and a folded throw.
    for x in (-.7, 0, .7):
        pavilion.box((.06, .3, .3), (x, FLOOR + .15, -POST + .22), DARK)
    pavilion.board((1.7, .05, .36), (0, FLOOR + .32, -POST + .22), TIMBER, bevel=.012, wobble=.003)
    pavilion.box((.6, .07, .3), (-.4, FLOOR + .38, -POST + .22), rgb(0x7d9a7f), bevel=.03, shade=(.85, 1.05))
    pavilion.box((.36, .06, .26), (.45, FLOOR + .375, -POST + .24), rgb(0xd8c49a), bevel=.02)

    # A lantern hung under the ridge from a short chain.
    top = Vector((0, RIDGE - .1, 0))
    lamp = top - Vector((0, .62, 0))
    pavilion.tube([top, lamp + Vector((0, .2, 0))], [.008, .008], IRON, sides=4, flat=Vector((0, 0, 1)))
    pavilion.lathe([(.09, .16, lit(IRON, .9)), (.05, .22, IRON), (.012, .24, lit(IRON, 1.2))], lamp, sides=6, smooth=False, weather=False)
    pavilion.box((.14, .025, .14), lamp + Vector((0, -.01, 0)), IRON, spread=0, weather=False)
    pavilion.lathe([(.06, 0, rgb(0xffe6a8)), (.07, .08, rgb(0xffe6a8)), (.06, .16, rgb(0xffe6a8))], lamp, sides=6, part="Lamp", smooth=False)
    for i in range(6):
        a = tau * i / 6
        pavilion.tube([lamp + Vector((.07 * cos(a), 0, .07 * sin(a))), lamp + Vector((.075 * cos(a), .16, .075 * sin(a)))], [.006, .006], IRON,
                      sides=3, flat=Vector((0, 0, 1)))

    # A climbing rose up each front post, from a pot at its foot.
    for x in (-POST, POST):
        foot = Vector((x - .16 * (1 if x > 0 else -1), FLOOR, POST + .16))
        pavilion.pot(foot, .1, rgb(0xb5673e))
        stem = [foot + Vector((0, .14, 0))] + [Vector((x + .07 * sin(t * 1.7), FLOOR + .25 + .26 * t, POST + .08 + .03 * cos(t * 2)))
                                               for t in range(7)]
        pavilion.tube(stem, [.012] * len(stem), lit(LEAF[0], .8), sides=4)
        for k, at in enumerate(stem[1:]):
            for side in (1, -1):
                pavilion.leaf(at, Vector((side * .8, .4, .5)), .12, *LEAF, spokes=4, rings=1, width=.7, droop=.1)
            if k % 2 or k > 3:
                pavilion.flower(at + Vector((0, .03, .07)), Vector((0, .5, 1)), .075, ROSE, HEART, petals=8, cup=.5, detail=1)


footings()
if STAGE == 1:
    stacked()
for build, stage in ((frame, 2), (roof, 3), (finish, 4)):
    if STAGE >= stage:
        build()

pavilion.export()
