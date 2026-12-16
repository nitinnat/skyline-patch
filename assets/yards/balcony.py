from math import pi, sin

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb

# The balcony's pieces, each a node of its own that the game lays at the yard's real size. Every piece is in tiles, in
# the game's frame, the middle of its tile at the origin: deck planks one to four tiles long and half a tile wide; the
# fascia that shows the deck's thickness along an edge tile and its corner; three paver tiles for the walkway and the kerb
# at its edge to the grass; the railing's post and its span one tile long; the gate; the name board with its stand; and
# the farm path's pieces, laid in setts between the same kerbs.
DECK = (rgb(0xc29462), rgb(0xd8ab78))
FASCIA = rgb(0xa8794c)
POST = rgb(0x8e6240)
RAIL = rgb(0x9b6b43)
SPINDLE = rgb(0xa77a50)
DARK = rgb(0x6b4a2f)
STONE = (rgb(0xb9a98e), rgb(0xa8987f), rgb(0xc4b49a), rgb(0xb0a18a))
KERB = rgb(0xa89b87)
SETT = (rgb(0x9c8e78), rgb(0x8f8270), rgb(0xa89983), rgb(0x958876))
MOSS = (.4, .45, .3)

TOP, GROOVE = .052, .02
LIP = .03

kit = Piece(337)
pick = kit.random


def grain(color, x, z, seed):
    streak = .05 * sin(13 * z + 3.1 * x + seed) + .035 * sin(5.3 * x + 29 * z + 2 * seed)
    return lit(color, 1 + streak)


# A shape drawn along x through the cross-section `profile` of (z, y) points, from one station to the next, turned by
# `spin`. The profile runs up its -z side and over the top, so its faces look outwards. `inset` moves a profile point
# in along x at the first and last station, and `paint` colours each point.
def extrude(stations, profile, paint, inset=lambda k: 0, closed=False, caps=False, spin=Matrix(), weather=False):
    ring = len(profile)
    vertices, colors, faces = [], [], []
    for s, x in enumerate(stations):
        end = -1 if s == 0 else 1 if s == len(stations) - 1 else 0
        for k, (z, y) in enumerate(profile):
            px = x - end * inset(k)
            vertices.append(spin @ Vector((px, y, z)))
            colors.append(paint(px, z, y, k))
        if s:
            for k in range(ring if closed else ring - 1):
                a, b = (s - 1) * ring + k, (s - 1) * ring + (k + 1) % ring
                faces.append((a, b, b + ring, a + ring))
    if caps:
        faces.append(tuple(reversed(range(ring))))
        faces.append(tuple(range(len(vertices) - ring, len(vertices))))
    kit.surface(vertices, faces, colors, weather=weather)


# A plank `length` tiles long: a flat top that falls steeply to a groove where it meets the next plank on every side,
# so the joints stay dark lines under snow. Its grain runs along it, its ends are darker, and each has its own tone.
def plank(length):
    kit.layer = f"Plank{length}"
    color = mix(*DECK, pick.random())
    seed = pick.uniform(0, 6)
    knots = {pick.randrange(length + 1): pick.uniform(.82, .9)}
    profile = [(-.25, GROOVE), (-.232, TOP), (.232, TOP), (.25, GROOVE)]

    def paint(x, z, y, k):
        station = round(x + length / 2)
        tone = grain(color, x, z, seed) if y > GROOVE else lit(color, .5)
        if y > GROOVE and abs(abs(x) - length / 2) < .05:
            tone = lit(tone, .84)
        return lit(tone, knots.get(station, 1) if k == 1 else 1)

    stations = [-length / 2 + k for k in range(length + 1)]
    extrude(stations, profile, paint, inset=lambda k: .018 if 0 < k < 3 else 0, caps=True)


for length in (1, 2, 3, 4):
    plank(length)

# The deck's thickness along an edge tile, standing just outside it on the +z side, nailed to the joists.
kit.layer = "Fascia"
extrude([-.5, .5], [(.5, TOP + .006), (.5 + LIP - .008, TOP + .006), (.5 + LIP, TOP - .004), (.5 + LIP, -.01)],
        lambda x, z, y, k: lit(grain(FASCIA, x, z, 1), .8 + 2.5 * max(0, y)))
for x in (-.25, .25):
    kit.nail((x, TOP - .022, .5 + LIP), (0, 0, 1), .006, IRON)
kit.layer = "Corner"
kit.box((LIP, TOP + .016, LIP), (.5 + LIP / 2, (TOP - .004) / 2, .5 + LIP / 2), lit(FASCIA, .92), skip=("-y",))


# A walkway tile of stones laid in sand, each a little proud of the joints between them and not quite square or level,
# each its own tone, the joints dark and a little mossy.
def stone(x0, z0, x1, z1, palette=STONE, gap=.026):
    color = lit(pick.choice(palette), pick.uniform(.92, 1.06))
    seed = pick.uniform(0, 6)
    low = .003
    corners = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    inner = [(x + (gap if x == x0 else -gap) + pick.uniform(-.008, .008), z + (gap if z == z0 else -gap) + pick.uniform(-.008, .008))
             for x, z in corners]
    vertices = [Vector((x, low, z)) for x, z in corners] + [Vector((x, pick.uniform(.013, .019), z)) for x, z in inner]
    colors = [mix(lit(color, .42), MOSS, .35)] * 4 + [lit(color, 1 + .09 * sin(9 * x + 7 * z + seed)) for x, z in inner]
    faces = [(7, 6, 5, 4)] + [(k, (k + 1) % 4, (k + 1) % 4 + 4, k + 4)[::-1] for k in range(4)]
    kit.surface(vertices, faces, colors, weather=False)


kit.layer = "Paver0"
for x0, z0 in ((-.5, -.5), (0, -.5), (-.5, 0), (0, 0)):
    stone(x0, z0, x0 + .5, z0 + .5)
kit.layer = "Paver1"
stone(-.5, -.5, .5, 0)
stone(-.5, 0, 0, .5)
stone(0, 0, .5, .5)
kit.layer = "Paver2"
stone(-.5, -.5, .5, 0)
stone(-.5, 0, .5, .5)

# The kerb along a walkway tile's +z edge, a step up from the stones and rounded off to the grass; its corner turns the
# kerb along the +x edge too.
KERB_W = .08
kerb_profile = [(.5 - KERB_W, .004), (.5 - KERB_W, .03), (.5 - KERB_W + .01, .037), (.5 - .014, .037), (.5, .024), (.5, -.02)]


def kerb_paint(x, z, y, k):
    return mix(lit(KERB, .88 + 3 * max(0, y) + .04 * sin(11 * x)), MOSS, .25 if y < .01 else 0)


kit.layer = "Kerb"
extrude([-.5, 0, .5], kerb_profile, kerb_paint)
kit.layer = "KerbCorner"
extrude([-.5, 0, .5], kerb_profile, kerb_paint)
extrude([-.5 + KERB_W, 0, .5], kerb_profile, kerb_paint, spin=Matrix.Rotation(pi / 2, 3, "Y"))


# A square post with chamfered corners on a plinth, a collar under its cap and a pyramid cap, `tall` high.
def post(at, tall, radius, color):
    kit.band([(radius * 1.3, 0, lit(color, .8)), (radius * 1.3, .07, color), (radius, .085, color), (radius, tall - .1, lit(color, 1.04)),
              (radius * 1.3, tall - .08, color), (radius * 1.3, tall - .04, color), (radius * .12, tall + .05, lit(color, 1.14))],
             at, sides=8, cap=True, smooth=False, phase=0)


kit.layer = "Post"
post((0, 0, 0), .84, .058, POST)


# The span between two posts: a chamfered handrail over a rail, four square spindles and a bottom rail.
def bar(y0, y1, half, color, chamfer=0):
    profile = [(-half, y0), (-half, y1 - chamfer), (-half + chamfer, y1), (half - chamfer, y1), (half, y1 - chamfer), (half, y0)]
    extrude([-.5, .5], profile, lambda x, z, y, k: lit(grain(color, x, z, 2), .86 + .14 * (k > 1)), closed=True, weather=True)


kit.layer = "Span"
bar(.74, .79, .06, RAIL, .02)
bar(.66, .7, .025, RAIL)
bar(.1, .14, .025, RAIL)
for x in (-.375, -.125, .125, .375):
    kit.box((.034, .52, .034), (x, .4, 0), lit(SPINDLE, pick.uniform(.95, 1.04)), skip=("+y", "-y"), shade=(.8, 1.04))

# The gate: two tall posts with knee braces under a beam whose ends are cut at a slant.
kit.layer = "Gate"
for side in (-1, 1):
    post((side * .6, 0, 0), 1.38, .075, POST)
    kit.beam((side * .6, 1.08, 0), (side * .28, 1.38, 0), (.07, .05), RAIL, bevel=.01)
beam = [(-.86, 1.38), (.86, 1.38), (.81, 1.52), (-.81, 1.52)]
kit.slab(beam, .16, (0, 0, 0), RAIL, bevel=.015, shade=(.82, 1.06))
for side in (-1, 1):
    for dy in (-.03, .03):
        kit.nail((side * .6, 1.45 + dy, .081), (0, 0, 1), .009)

# The name board's two legs, at the board's middle.
kit.layer = "Stand"
for side in (-1, 1):
    post((side * .9, 0, 0), .86, .045, POST)


# The name board, upright about its middle: a plate for the painted name inside a moulded frame, under a little cap.
# The game leans it back towards the camera and paints the name on the `Sign` plate, front and back. It stands well off
# the ground, so it takes no damp from it.
W, H, DEEP = 2.5, .76, .08
kit.layer = "Board"
kit.box((W, H, DEEP), (0, 0, 0), DARK, bevel=.012, shade=(.86, 1.02), weather=False)
for z in (1, -1):
    for y in (-1, 1):
        kit.box((W - .02, .07, .03), (0, y * (H / 2 - .035), z * (DEEP / 2 + .012)), lit(RAIL, .95), bevel=.01, weather=False)
    for x in (-1, 1):
        kit.box((.07, H - .14, .03), (x * (W / 2 - .035), 0, z * (DEEP / 2 + .012)), lit(RAIL, .95), bevel=.01, weather=False)
    for x in (-1, 1):
        for y in (-1, 1):
            kit.nail((x * (W / 2 - .035), y * (H / 2 - .035), z * (DEEP / 2 + .028)), (0, 0, z), .01)
kit.box((W + .1, .05, DEEP + .1), (0, H / 2 + .025, 0), lit(POST, .9), bevel=.012, shade=(.8, 1.06), weather=False)
plate = (W / 2 - .07, H / 2 - .07, DEEP / 2 + .002)
kit.face([(-plate[0], -plate[1], plate[2]), (plate[0], -plate[1], plate[2]), (plate[0], plate[1], plate[2]), (-plate[0], plate[1], plate[2])],
         [(1, 1, 1)] * 4, part="Sign", weather=False)


# The farm path's pieces, in setts between kerbs like the walkway's, two of each. A piece is named for the sides of its
# tile the path runs out of, counted round from +z: 0 is +z, 1 is +x, 2 is -z and 3 is -x. Its other sides are kerbed,
# and where it runs out of two sides that meet, a square end of kerb stands in the corner between them, so the kerbs
# of the tiles beside it stop against something. A straight run is laid in courses across it, broken joint on broken
# joint; a junction in a square of setts, with a band of them across each side it runs out of.
EDGE = .5 - KERB_W
SETT_GAP = .014
PATHS = {"End": {2}, "Straight": {0, 2}, "Corner": {1, 2}, "Tee": {1, 2, 3}, "Cross": {0, 1, 2, 3}}


def side(k):
    return Matrix.Rotation(k * pi / 2, 3, "Y")


def sett(k, x0, z0, x1, z1):
    a, b = side(k) @ Vector((x0, 0, z0)), side(k) @ Vector((x1, 0, z1))
    stone(*(round(v, 6) for v in (min(a.x, b.x), min(a.z, b.z), max(a.x, b.x), max(a.z, b.z))), SETT, SETT_GAP)


def courses(z0, z1, rows):
    depth = (z1 - z0) / rows
    width = 2 * EDGE / 3
    for row in range(rows):
        joints = (1, 2) if row % 2 == 0 else (.5, 1.5, 2.5)
        edges = [-EDGE, *(-EDGE + width * k + pick.uniform(-.015, .015) for k in joints), EDGE]
        for x0, x1 in zip(edges, edges[1:]):
            sett(0, x0, z0 + row * depth, x1, z0 + (row + 1) * depth)


def lines(count):
    return [-EDGE + 2 * EDGE * k / count + (pick.uniform(-.015, .015) if 0 < k < count else 0) for k in range(count + 1)]


def nub(k):
    at = side(k) @ Vector((EDGE + KERB_W / 2, .0085, EDGE + KERB_W / 2))
    kit.box((KERB_W, .057, KERB_W), at, KERB, bevel=.01, skip=("-y",), shade=(.82, 1.06), weather=False)


for name, open_sides in PATHS.items():
    kerbed = {0, 1, 2, 3} - open_sides
    for variant in range(2):
        kit.layer = f"Path{name}{variant}"
        if name == "Straight":
            courses(-.5, .5, 4)
        elif name == "End":
            courses(-.5, EDGE, 4)
        else:
            xs, zs = lines(4), lines(4)
            for x0, x1 in zip(xs, xs[1:]):
                for z0, z1 in zip(zs, zs[1:]):
                    sett(0, x0, z0, x1, z1)
            for k in sorted(open_sides):
                edges = lines(3)
                for x0, x1 in zip(edges, edges[1:]):
                    sett(k, x0, EDGE, x1, .5)
        for k in sorted(kerbed):
            start = -EDGE if (k - 1) % 4 in kerbed else -.5
            extrude([start, (start + .5) / 2, .5], kerb_profile, kerb_paint, spin=side(k))
        for k in sorted(open_sides):
            if (k + 1) % 4 in open_sides:
                nub(k)

# Where the path comes through the railing, the walkway's kerb along its +z edge gives way to the path's, and only its
# two square ends stand, against the kerbs either side.
kit.layer = "KerbGap"
nub(3)
nub(0)

# The garden fence round a bed yard: a split cedar post with a weathered cap, and the span to the next post of two
# split rails, each a little out of true and sagging, nailed at both ends.
CEDAR = rgb(0x9a6a44)
SILVER = rgb(0x8f8170)
kit.layer = "FencePost"
post((0, 0, 0), .8, .052, mix(CEDAR, SILVER, .3))


def split_rail(y, seed):
    half, tall = .026, .034
    profile = [(-half, y - tall), (-half - .004, y + tall * .4), (-half * .3, y + tall), (half * .7, y + tall * .9), (half, y), (half * .5, y - tall)]
    stations = [-.5, -.25, 0, .25, .5]
    color = mix(CEDAR, SILVER, pick.uniform(.25, .45))
    ring = len(profile)
    vertices, colors, faces = [], [], []
    for s, x in enumerate(stations):
        wobble = pick.uniform(-.004, .004) if 0 < s < len(stations) - 1 else 0
        for k, (z, py) in enumerate(profile):
            vertices.append(Vector((x, py - .012 * (1 - (2 * x) ** 2), z + wobble)))
            colors.append(lit(grain(color, x, z, seed), .8 + 2 * (py - y + tall)))
        if s:
            for k in range(ring):
                a, b = (s - 1) * ring + k, (s - 1) * ring + (k + 1) % ring
                faces.append((a, b, b + ring, a + ring))
    kit.surface(vertices, faces, colors, weather=True)
    for x in (-.47, .47):
        kit.nail((x, y, half + .004), (0, 0, 1), .007, IRON)


kit.layer = "FenceRail"
split_rail(.3, 1)
split_rail(.58, 4)

kit.layer = None
kit.export()
