from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A black iron feeder pole in a round stone, with a finial on top and a scrolled arm to each side. From the left hangs
# a tube of seed behind sage bands, a tray at its foot and two perches through it; from the right a little wooden
# hopper with a sage roof. Each swings from its hook on its own, and seed spilled from them lies on the ground.
STONE = rgb(0xa39a88)
SAGE = rgb(0x5f7a68)
SEED = rgb(0xc9a46a)
HONEY = rgb(0xb88a5a)
CREAM = rgb(0xd9c7a2)
SEEDS = [rgb(c) for c in (0x3a2a1e, 0xc9a46a, 0x8a6a42)]
TOP = 1.62

feeder = Piece(323)
pick = feeder.random

feeder.lathe([(.1, 0, lit(STONE, .8)), (.11, .03, STONE), (.095, .05, lit(STONE, 1.1)), (.03, .055, STONE)], (0, 0, 0), sides=10, smooth=False)
feeder.tube([Vector((0, .04, 0)), Vector((0, TOP, 0))], [.017, .014], IRON, sides=6, flat=Vector((0, 0, 1)))
feeder.lathe([(.02, 0, IRON), (.028, .012, lit(IRON, 1.2)), (.012, .03, IRON), (.001, .045, lit(IRON, 1.3))], (0, TOP - .01, 0), sides=6)
for side in (-1, 1):
    hook = Vector((side * .3, TOP - .05, 0))
    arm = [Vector((0, TOP - .14, 0)), Vector((side * .1, TOP - .04, 0)), Vector((side * .22, TOP + .02, 0)), Vector((side * .3, TOP - .005, 0)), hook]
    feeder.tube(arm, [.009, .009, .008, .008, .007], IRON, sides=5, flat=Vector((0, 0, 1)))
    curl = [Vector((side * (.03 + .05 * t * cos(5 * t)), TOP - .19 + .04 * t * sin(5 * t) + .05 * t, 0)) for t in (k / 6 for k in range(7))]
    feeder.tube(curl, [.006] * 7, IRON, sides=4, flat=Vector((0, 0, 1)))
for k in range(20):
    a = pick.uniform(0, tau)
    d = pick.uniform(.12, .2) if k % 2 else pick.uniform(.12, .3)
    at = Vector((cos(a) * d, .003, sin(a) * d * .6))
    s = pick.uniform(.006, .01)
    feeder.face([at + Vector((-s, 0, 0)), at + Vector((0, 0, s * .7)), at + Vector((s, 0, 0)), at + Vector((0, 0, -s * .7))], [SEEDS[k % 3]] * 4,
                weather=False)

# The tube feeder: a wire to a domed cap, the column of seed in sage bands, a tray at its foot, and crossed perches.
x, hang = -.3, "Hang"
feeder.tube([Vector((x, TOP - .055, 0)), Vector((x, TOP - .18, 0))], [.003, .003], IRON, sides=3, part=hang, flat=Vector((0, 0, 1)))
feeder.lathe([(.068, 0, lit(SAGE, .8)), (.072, .012, SAGE), (.05, .035, lit(SAGE, 1.1)), (.014, .06, lit(SAGE, 1.2)), (.001, .068, SAGE)],
             (x, TOP - .25, 0), sides=10, part=hang)
feeder.band([(.045, TOP - .56, lit(SEED, .9)), (.045, TOP - .41, SEED), (.045, TOP - .26, lit(SEED, 1.1))], (x, 0, 0), sides=10, part=hang)
for y in (TOP - .27, TOP - .41, TOP - .55):
    feeder.band([(.049, y - .008, lit(SAGE, .85)), (.049, y + .008, lit(SAGE, 1.1))], (x, 0, 0), sides=10, part=hang)
feeder.lathe([(.06, 0, lit(SAGE, .8)), (.075, .02, SAGE), (.078, .032, lit(SAGE, 1.15)), (.04, .034, lit(SEED, .8)), (.001, .036, SEED)],
             (x, TOP - .59, 0), sides=10, part=hang)
for y, turn in ((TOP - .35, 0), (TOP - .49, pi / 2)):
    along = Vector((cos(turn), 0, sin(turn))) * .085
    feeder.tube([Vector((x, y, 0)) - along, Vector((x, y, 0)) + along], [.004, .004], IRON, sides=3, part=hang, flat=Vector((0, 1, 0)))

# The hopper: a cream box of seed on a tray with rails, under a sage roof of two boards.
x, hang = .3, "Hang2"
y = TOP - .4
feeder.tube([Vector((x, TOP - .055, 0)), Vector((x, y + .15, 0))], [.003, .003], IRON, sides=3, part=hang, flat=Vector((0, 0, 1)))
feeder.board((.22, .02, .18), (x, y - .1, 0), HONEY, bevel=.005, wobble=.006, part=hang)
for z in (-.08, .08):
    feeder.board((.2, .016, .014), (x, y - .082, z), lit(HONEY, .9), bevel=.004, wobble=.004, part=hang)
feeder.board((.14, .16, .12), (x, y, 0), CREAM, bevel=.006, wobble=.004, part=hang, shade=(.85, 1.05))
feeder.box((.1, .03, .002), (x, y - .065, .061), lit(SEED, .8), part=hang)
for s in (-1, 1):
    feeder.board((.13, .016, .24), (x + s * .055, y + .115, 0), lit(SAGE, 1.05 if s > 0 else .95), Matrix.Rotation(-s * .6, 4, "Z"), bevel=.005, wobble=.004,
                 part=hang, shade=(.85, 1.1))
feeder.board((.03, .02, .25), (x, y + .155, 0), lit(SAGE, .8), bevel=.006, wobble=.003, part=hang)

feeder.export()
