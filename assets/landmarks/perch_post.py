from math import cos, pi, sin, tau

from mathutils import Vector

from kit import IRON, Piece, lit, mix, rgb

# The Bird Table landmark: a weathered oak post with perch arms jutting at three heights, a woven nest cup on one, a
# shallow dish of seed on another and a carved wooden songbird on its cap, set among stones and seedheads.
OAK = rgb(0x8a6a48)
DARK = rgb(0x5e4630)
CARVED = (rgb(0x9c7a52), rgb(0xc9a274))
NEST = (rgb(0x7a5a34), rgb(0xa88a5a))
SEED = (rgb(0xc9a76a), rgb(0x6b5236))
DISH = rgb(0x6d7b84)
STONES = [rgb(c) for c in (0xa59d90, 0x978f82, 0xb3ab9e)]
GRASS = (rgb(0x6c7a3a), rgb(0xb5a35a))
TALL = 1.55

post = Piece(57504)
pick = post.random

for k in range(5):
    a = tau * k / 5 + .3
    post.blob((.13 * cos(a), .02, .13 * sin(a)), (pick.uniform(.05, .07), .03, pick.uniform(.04, .06)), pick.choice(STONES), sides=6, rings=3)
post.board((.11, TALL, .11), (0, TALL / 2, 0), OAK, bevel=.02, skip=("-y",), wobble=.006, shade=(.6, 1.05))
for y in (.3, .62, 1.1):
    post.band([(.068, y, lit(DARK, .9)), (.07, y + .008, DARK), (.068, y + .016, lit(DARK, .9))], (0, 0, 0), sides=4, smooth=False)
post.lathe([(.085, TALL, lit(OAK, .9)), (.09, TALL + .02, OAK), (.07, TALL + .05, lit(OAK, 1.1)), (.02, TALL + .07, lit(OAK, 1.15))],
           (0, 0, 0), sides=4, smooth=False)

# The arms: round rods through the post, each with a turned knob at its end.
arms = ((.95, .0, .34), (1.25, pi * .85, .3), (.7, pi * 1.45, .26))
for y, a, reach in arms:
    out = Vector((cos(a), 0, sin(a)))
    tip = out * reach + Vector((0, y + .02, 0))
    post.tube([out * -.07 + Vector((0, y, 0)), tip], [.018, .015], lit(OAK, .95), sides=6)
    post.lathe([(.022, -.01, OAK), (.026, .01, lit(OAK, 1.1)), (.012, .03, OAK)], tip, sides=6)
    post.nail(out * .057 + Vector((0, y + .03, 0)), out, .007, IRON)

# A woven nest cup on the first arm and a dish of seed on the second.
nest = Vector((cos(0) * .25, .985, 0))
for k in range(4):
    r = .06 + .012 * k
    post.band([(r, .008 * k, lit(NEST[k % 2], .85)), (r + .012, .008 * k + .012, NEST[(k + 1) % 2])], nest, sides=10, smooth=False, phase=.3 * k)
post.lathe([(.06, .004, lit(NEST[0], .55)), (.0, .012, lit(NEST[0], .45))], nest, sides=10)
for k in range(3):
    a = tau * k / 3
    post.blob(nest + Vector((.022 * cos(a), .022, .022 * sin(a))), (.016, .012, .012), rgb(0x9cc4d0), sides=6, rings=3, lumps=.02)
dish = Vector((cos(pi * .85) * .24, 1.285, sin(pi * .85) * .24))
post.lathe([(.04, 0, lit(DISH, .7)), (.08, .03, DISH), (.074, .032, lit(DISH, 1.15)), (.04, .01, lit(DISH, .8))], dish, sides=12, smooth=False)
for k in range(14):
    a = tau * k / 14
    r = pick.uniform(0, .055)
    post.blob(dish + Vector((r * cos(a), .022, r * sin(a))), (.008, .005, .006), SEED[k % 2], sides=4, rings=2, lumps=.1)

# The carved songbird on the cap, chisel facets left in, its head turned to the camera.
bird = Vector((0, TALL + .07, 0))
post.blob(bird + Vector((0, .055, 0)), (.08, .05, .045), CARVED[0], sides=8, rings=4, lumps=.06)
post.blob(bird + Vector((.06, .11, .01)), (.038, .036, .034), CARVED[1], sides=8, rings=4, lumps=.05)
post.lathe([(.014, 0, CARVED[1]), (.002, .03, lit(CARVED[0], .8))], bird + Vector((.094, .11, .016)), sides=5)
for side in (1, -1):
    post.face([bird + Vector((.074, .122, side * .028)), bird + Vector((.082, .122, side * .03)), bird + Vector((.082, .13, side * .028)),
               bird + Vector((.074, .13, side * .026))][::side], [lit(DARK, .5)] * 4, weather=False)
tail = [bird + Vector((-.07, .07, 0)), bird + Vector((-.13, .1, 0)), bird + Vector((-.14, .12, 0))]
post.tube(tail, [.02, .016, .004], lit(CARVED[0], .9), sides=4, flat=Vector((0, 0, 1)))
for side in (1, -1):
    post.blob(bird + Vector((-.01, .065, side * .04)), (.055, .025, .01), lit(CARVED[0], .85), sides=6, rings=3, lumps=.04)
for x in (-.012, .022):
    post.tube([bird + Vector((x, .01, 0)), bird + Vector((x, -.002, 0))], [.004, .004], DARK, sides=4)

# Seedheads in the stones.
for k in range(7):
    a = tau * k / 7 + .2
    foot = Vector((.18 * cos(a), 0, .18 * sin(a)))
    tip = foot + Vector((pick.uniform(-.04, .04), pick.uniform(.18, .3), pick.uniform(-.04, .04)))
    post.tube([foot, tip], [.004, .002], GRASS[0], sides=3)
    post.blob(tip, (.01, .03, .01), mix(GRASS[1], GRASS[0], pick.random() * .4), sides=5, rings=3, lumps=.15)

post.export()
