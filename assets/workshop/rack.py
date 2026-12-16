from math import cos, sin, tau

from mathutils import Vector

from kit import BRASS, OAK, Piece, lit, rgb

# The shed's drying rack on the east wall over the sacks: an oak peg rail on two iron brackets, six turned pegs, with
# a loop of jute twine left on the first. The frame is the press bench's: x along the wall, the wall at z = 0 and the
# room toward +z, the rail RAIL up. Each bunch is a node of its own, hung by its twine from a peg tip at the origin,
# heads down: lavender, statice and strawflowers, and yarrow with grass seed heads, in their dried colours.
rack = Piece(715)
RAIL, LONG, PEGS = 2.05, 1.5, 6
JUTE = rgb(0xb89a68)
IRON = rgb(0x3c3834)
STEMS = (rgb(0x8f8a5a), rgb(0x7f7a4c))
DRIED = {
    "lavender": rgb(0x8e7aa8),
    "statice": (rgb(0x9a7fb6), rgb(0xe9e2d0), rgb(0xd7b0c8)),
    "strawflower": (rgb(0xc8763a), rgb(0xd9b04a), rgb(0xb5513f)),
    "yarrow": rgb(0xd2b04e),
    "grass": rgb(0xc9b07a),
}
PEG_X = [-LONG / 2 + .15 + k * (LONG - .3) / (PEGS - 1) for k in range(PEGS)]

rack.board((LONG, .12, .034), (0, RAIL, .017), OAK, wobble=.002, bevel=.008)
rack.board((LONG - .04, .02, .024), (0, RAIL + .07, .014), lit(OAK, .9), wobble=.002, bevel=.005)
for x in (-LONG / 2 + .08, LONG / 2 - .08):
    rack.box((.02, .14, .012), (x, RAIL - .1, .006), IRON, bevel=.003, part="Gloss")
    rack.box((.02, .012, .09), (x, RAIL - .165, .045), IRON, bevel=.003, part="Gloss")
    rack.tube([(x, RAIL - .16, .088), (x, RAIL - .05, .03)], [.006, .006], IRON, sides=5, part="Gloss")
    for dy in (-.025, .025):
        rack.disc((x, RAIL + dy, .035), (0, 0, 1), .007, BRASS, sides=6, part="Gloss")
for x in PEG_X:
    rack.spindle((x, RAIL, .034), (x, RAIL + .012, .124), [(0, .016), (.25, .012), (.6, .009), (.85, .012), (.95, .016), (1, .006)], OAK)
loop = [Vector((PEG_X[0] + .025 * cos(a), RAIL - .03 - .04 * (1 - sin(a)), .06)) for a in [tau * k / 10 for k in range(11)]]
rack.tube(loop, [.003] * len(loop), JUTE, sides=4)


# The stems gathered at the twine and fanned below it, `heads` drawn at each stem's lower end.
def bunch(name, stems, heads, spread=.09, long=.4):
    rack.layer = name
    rack.tube([(0, 0, 0), (0, -.05, 0)], [.003, .003], JUTE, sides=4)
    rack.lathe([(.016, -.075, JUTE), (.019, -.065, lit(JUTE, 1.1)), (.017, -.05, JUTE)], (0, 0, 0), sides=8)
    for k in range(stems):
        a = tau * k / stems + rack.random.uniform(-.3, .3)
        fan = rack.random.uniform(.35, 1) * spread
        tip = Vector((cos(a) * fan, -.06 - long * rack.random.uniform(.85, 1.05), sin(a) * fan * .6 + .03))
        rack.tube([Vector((0, -.06, .0)), Vector((tip.x * .3, -.06 + (tip.y + .06) * .45, tip.z * .3)), tip],
                  [.003, .0028, .0024], STEMS[k % 2], sides=4)
        heads(tip, k)


def spike(tip, k):
    for b in range(6):
        rack.blob(tip + Vector((0, .016 * b, 0)), (.011, .015, .011), lit(DRIED["lavender"], .85 + .04 * b), sides=5, rings=2, lumps=.15)


def papery(tip, k):
    if k % 3 == 2:
        for p in range(8):
            a = tau * p / 8
            rack.box((.032, .005, .014), tip + Vector((cos(a) * .02, -.005, sin(a) * .02)), lit(DRIED["strawflower"][k % 3], 1 + .06 * (p % 2)),
                     spread=.03, bevel=.001)
        rack.blob(tip + Vector((0, -.01, 0)), (.013, .008, .013), rgb(0xc8a04a), sides=6, rings=2, lumps=.05)
        return
    for b in range(6):
        at = tip + Vector((rack.random.uniform(-.026, .026), rack.random.uniform(-.014, .028), rack.random.uniform(-.026, .026)))
        rack.blob(at, (.017, .014, .017), DRIED["statice"][(k + b) % 3], sides=5, rings=2, lumps=.3)


def heads_and_grass(tip, k):
    if k % 2:
        rack.blob(tip + Vector((0, -.016, 0)), (.013, .036, .013), lit(DRIED["grass"], 1 + .04 * (k % 3)), sides=5, rings=3, lumps=.1)
        return
    for b in range(7):
        at = tip + Vector((rack.random.uniform(-.028, .028), -.005, rack.random.uniform(-.028, .028)))
        rack.blob(at, (.019, .009, .019), lit(DRIED["yarrow"], .9 + .03 * b), sides=5, rings=2, lumps=.2)


bunch("Bunch0", 14, spike, spread=.07)
bunch("Bunch1", 12, papery, spread=.1, long=.34)
bunch("Bunch2", 14, heads_and_grass, spread=.09, long=.42)

rack.layer = None
rack.export()
