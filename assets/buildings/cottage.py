from math import atan2, cos, pi, sin, tan, tau

from mathutils import Matrix, Vector

from kit import UP, Building, Wall, lit, rgb

W, D = 4.7, 2.4
HW, HD = W / 2, D / 2
BASE, EAVE, RISE = .22, 2.32, 1.35
RIDGE = EAVE + RISE
OVERHANG, GABLE = .22, .2
PITCH = atan2(RISE, HD)
LAP = .19

WALL = rgb(0xf1e4cc)
TRIM = rgb(0x7d5c40)
DOOR = rgb(0x56785a)
SAGE = rgb(0x7b9478)
SAGE_DARK = rgb(0x617a5f)
BRASS = rgb(0xe3c36b)
IRON = rgb(0x34383c)
PLANK = rgb(0xa9814f)
POST = rgb(0x6b4a2f)
CLAY = rgb(0xb4603f)
SOIL = rgb(0x4a3426)
BARK = (rgb(0x6b4a2f), rgb(0x7d5a3a))
GRAIN = rgb(0xe6cc9e)
GLASS = rgb(0x4a5a66)
STONES = [rgb(c) for c in (0xa39d92, 0x8f8a80, 0xb7b1a5, 0x827d74)]
SHINGLES = [rgb(c) for c in (0xa9553e, 0x9c4d39, 0xb4614a, 0x974c3b)]
# The window boxes' greens and blooms are painted by the game in the season's colours over these shades.
SHADE = (1, 1, 1)


# An old roof: the ridge has settled a little in the middle.
def settle(p):
    if p.y < EAVE:
        return p
    return Vector((p.x, p.y - .06 * min(1, (p.y - EAVE) / RISE) * max(0, 1 - (p.x / (HW + GABLE)) ** 2), p.z))


# The top of the front slope's shingles, z in front of the ridge.
def slope_at(z):
    return RIDGE - z * tan(PITCH) + .03


cottage = Building(259, settle)
pick = cottage.random
front = Wall(cottage, (-HW, 0, HD), (1, 0, 0))
east = Wall(cottage, (HW, 0, HD), (0, 0, -1))
west = Wall(cottage, (-HW, 0, -HD), (0, 0, 1))

door = (HW - .4, BASE, HW + .4, 1.76)
panes = [(HW + x - .36, 1.0, HW + x + .36, 1.76) for x in (-1.45, 1.45)]
vent = (HD - .13, EAVE + .5, HD + .13, EAVE + .78)


def gable(y):
    inset = max(0, HD * (y - EAVE) / RISE)
    return inset, D - inset


# The walls: lapped boards over a stone plinth, with corner boards, a drip board above the stones, a louvred vent in
# each gable and a plain back.
front.laps([*(BASE + LAP * k for k in range(11)), EAVE - .03], lambda y: (0, W), WALL, (door, *panes))
for wall in (east, west):
    wall.laps([*(BASE + LAP * k for k in range(19)), RIDGE - .05], gable, WALL, (vent,))
    wall.panel(*vent, -.04, lit(TRIM, .35))
    wall.reveal(*vent, .04, TRIM)
    for k in range(4):
        wall.box((.24, .03, .05), HD, vent[1] + .04 + k * .065, -.035, TRIM, skip=("-z", "-x", "+x"), shade=(.7, 1.05))
    wall.box((.36, .05, .04), HD, vent[1] - .025, .01, TRIM, bevel=.01)
    wall.box((.36, .05, .04), HD, vent[3] + .025, .01, TRIM, bevel=.01)
    wall.box((D + .08, .07, .05), D / 2, BASE + .035, .028, TRIM, bevel=.014, spread=.03)
    wall.footing(D, BASE - .03, STONES)
for wall, length in ((front, W), (east, D), (west, D)):
    for x in (.05, length - .05):
        wall.box((.1, EAVE - BASE - .06, .04), x, (EAVE + BASE) / 2 - .03, .03, TRIM, bevel=.012, shade=(.94, .82))
for a, b in ((-.04, door[0] - .1), (door[2] + .1, W + .04)):
    front.box((b - a, .07, .05), (a + b) / 2, BASE + .035, .028, TRIM, bevel=.014, spread=.03)
front.footing(W, BASE - .03, STONES, (door[0] - .14, door[2] + .14))
cottage.face([(HW, BASE, -HD), (-HW, BASE, -HD), (-HW, EAVE, -HD), (HW, EAVE, -HD)], [lit(WALL, .6)] * 4)

for pane in panes:
    front.window(*pane, TRIM, casing=.07, sill=.08)

# A panelled door in a shallow frame, under a head with a little cornice, on a stone step.
x0, y0, x1, y1 = door
deep = .035
middle = (x0 + x1) / 2
front.panel(x0, y0, x1, y1, -deep, lit(DOOR, .3))
front.reveal(x0, y0, x1, y1, deep, TRIM, foot=False)
for x in (x0 - .045, x1 + .045):
    front.box((.09, y1 - y0, .045), x, (y0 + y1) / 2, .012, TRIM, bevel=.012, spread=.03)
front.box((x1 - x0 + .28, .11, .06), middle, y1 + .055, .012, TRIM, bevel=.014, spread=.03)
front.box((x1 - x0 + .36, .035, .085), middle, y1 + .125, .012, TRIM, bevel=.01, spread=.03)
front.box((x1 - x0 - .03, y1 - y0 - .015, .035), middle, (y0 + y1) / 2, -deep, DOOR, bevel=.008, shade=(.86, 1.04))
for column in (-1, 1):
    for low, high in ((y0 + .12, y0 + .62), (y0 + .74, y1 - .12)):
        front.box((.25, high - low, .014), middle + column * .18, (low + high) / 2, 0, lit(DOOR, 1.1), bevel=.012, skip=("-z",))
        front.panel(middle + column * .18 - .1, low + .05, middle + column * .18 + .1, high - .05, .016, lit(DOOR, .96), (1.06, .9))
front.box((.035, .14, .012), x1 - .1, y0 + .74, 0, BRASS)
front.box((.05, .05, .045), x1 - .1, y0 + .72, 0, BRASS, bevel=.016)
cottage.box((1.05, .2, .34), (0, .1, HD + .17), STONES[2], bevel=.03, skip=("-y",), shade=(.82, 1.05))

LAMP = (HW + .6, 1.5)
front.lantern(*LAMP, IRON)

cottage.roof((-HW - GABLE, RIDGE, 0), (1, 0, 0), W + 2 * GABLE, HD + OVERHANG, PITCH, SHINGLES, TRIM, widths=(.25, 3 * W), exposure=.21, fascia=.14, lift=.05, butts=True)
for x in (-HW - GABLE - .01, HW + GABLE + .01):
    cottage.box((.05, .16, .05), (x, RIDGE - .04, 0), TRIM, bevel=.012)
    cottage.lathe([(.035, 0, TRIM), (.04, .03, lit(TRIM, 1.1)), (.01, .08, TRIM)], (x, RIDGE + .03, 0), sides=6, smooth=False)
cottage.lathe([(.09, 0, lit(IRON, 1.4)), (.045, .05, IRON), (.045, .3, IRON), (.11, .32, IRON), (.014, .42, lit(IRON, 1.3))], (-1, slope_at(.38) - .04, .38))
cottage.box((W - .04, EAVE, D - .04), (0, EAVE / 2, 0), WALL, part="Shadow", skip=("-y",))

# A roof light on the front slope, so the long slope is broken before the dormer and the chimney come. It is dark glass
# until the loft is built under it.
SKY_DOWN = Vector((0, -sin(PITCH), cos(PITCH)))
SKY_OUT = Vector((0, cos(PITCH), sin(PITCH)))
on_roof = Matrix((Vector((1, 0, 0)), SKY_OUT, Vector((1, 0, 0)).cross(SKY_OUT))).transposed()
SKY, LONG, WIDE = Vector((-1.75, slope_at(.62) - .02, .62)), .62, .5
cottage.box((WIDE + .12, .03, LONG + .12), SKY, lit(IRON, 1.5), on_roof, bevel=.01)
for x in (-1, 1):
    cottage.box((.06, .1, LONG), SKY + Vector((x * (WIDE - .06) / 2, 0, 0)) + SKY_OUT * .05, TRIM, on_roof, bevel=.012, skip=("-y",))
for z in (-1, 1):
    cottage.box((WIDE, .1, .06), SKY + SKY_DOWN * (z * (LONG - .06) / 2) + SKY_OUT * .05, TRIM, on_roof, bevel=.012, skip=("-y",))
cottage.box((WIDE - .1, .03, .03), SKY + SKY_OUT * .07, TRIM, on_roof)


def skylight(lift):
    return [SKY + SKY_OUT * lift + Vector((x * (WIDE - .1) / 2, 0, 0)) + SKY_DOWN * (z * (LONG - .1) / 2) for x, z in ((-1, 1), (1, 1), (1, -1), (-1, -1))]


cottage.face(skylight(.06), [GLASS] * 4, weather=False)

cottage.anchor("Door", front.at(middle, 0, 0))
cottage.anchor("Light", front.at(LAMP[0], LAMP[1] + .1, .7))

# Level one: board shutters beside both front windows, and a box of flowers under each. The greens and the blooms are
# separate parts, so the game can paint them the season's colours.
cottage.layer = "WindowBoxes"
facing = (front.out * .6 + UP).normalized()
for x0, y0, x1, y1 in panes:
    centre = (x0 + x1) / 2
    for side in (-1, 1):
        x = centre + side * (.36 + .075 + .14)
        front.box((.27, y1 - y0 + .1, .03), x, (y0 + y1) / 2, .015, SAGE, bevel=.008, spread=.05)
        for k in range(1, 3):
            front.panel(x - .135 + .09 * k - .004, y0 - .03, x - .135 + .09 * k + .004, y1 + .03, .046, lit(SAGE, .7))
        for y in (y0 + .1, y1 - .1):
            front.box((.24, .055, .02), x, y, .045, SAGE_DARK, bevel=.006)
            front.box((.1, .02, .01), x - side * .09, y, .065, IRON)
        front.box((.03, .6, .02), x, (y0 + y1) / 2, .045, SAGE_DARK, tilt=side * .42, bevel=.006)
    front.box((.92, .2, .22), centre, .84, .01, SAGE, bevel=.016, shade=(.78, 1.04))
    front.box((.96, .03, .24), centre, .955, 0, lit(SAGE, 1.06), bevel=.008)
    front.box((.86, .02, .18), centre, .96, .03, SOIL, skip=("-y",))
    for out in (-.34, .34):
        front.box((.05, .12, .12), centre + out, .69, 0, SAGE_DARK, bevel=.008)
    for k in range(26):
        x = centre - .41 + .82 * (k + pick.uniform(.1, .9)) / 26
        base = front.at(x, .97, .07 + .09 * (k % 3) / 2 + pick.uniform(-.02, .02))
        turn = pick.uniform(0, tau)
        lean = pick.uniform(.35, .9)
        reach = pick.uniform(.08, .13)
        tip = base + Vector((cos(turn) * sin(lean), cos(lean), sin(turn) * sin(lean))) * reach
        side = Vector((-sin(turn), 0, cos(turn))) * reach * .22
        crease = (base + tip) / 2 + UP * reach * .08
        if (crease + side - base).cross(crease - base).dot(UP + front.out) < 0:
            side = -side
        cottage.surface([base, crease + side, tip, crease - side, crease], [(0, 4, 3), (0, 1, 4), (4, 1, 2), (4, 2, 3)],
                        [lit(SHADE, .55), lit(SHADE, .85), SHADE, lit(SHADE, .85), lit(SHADE, .95)], f"Leaves{k % 2}", weather=False)
    for k in range(11):
        x = centre - .38 + .76 * (k + pick.uniform(.2, .8)) / 11
        head = front.at(x, 1.03 + pick.uniform(0, .09), .09 + pick.uniform(-.04, .05))
        across = facing.cross(front.right).normalized()
        petals = 5
        ring = [head + (front.right * cos(tau * p / petals + k) + across * sin(tau * p / petals + k)) * pick.uniform(.034, .042) for p in range(petals)]
        lobes = [head + (front.right * cos(tau * (p + .5) / petals + k) + across * sin(tau * (p + .5) / petals + k)) * .022 for p in range(petals)]
        heart = head + facing * .012
        points = [heart, *ring, *lobes]
        faces = [(0, 1 + p, 1 + petals + p) for p in range(petals)] + [(0, 1 + petals + (p - 1) % petals, 1 + p) for p in range(petals)]
        shades = [lit(SHADE, .7)] + [SHADE] * petals + [lit(SHADE, .86)] * petals
        cottage.surface(points, faces, shades, f"Blooms{k % 3}", weather=False)
        cottage.blob(heart + facing * .004, (.011, .008, .011), rgb(0xf2d36b), sides=4, rings=1, lumps=0)
        cottage.tube([head - UP * .1 - front.out * .03, head - facing * .01], [.005, .004], rgb(0x4f8a3a), sides=3, flat=front.right)
    cottage.box((.9, .22, .24), front.at(centre, .85, .13), SAGE, part="Shadow")

# Level two: a timber porch along the front. A plank floor, two posts with braces under a beam, and a lean-to roof
# that springs from the main roof; a bench under the left window and a lantern hung from the beam left of the door.
cottage.layer = "Porch"
SPAN, REACH = W - .3, .56
for k in range(5):
    z = HD + (k + .5) * REACH / 5
    cottage.box((SPAN, .1, REACH / 5 - .012), (0, .05, z), cottage.tone(PLANK, .08), bevel=.01, skip=("-y",), shade=(.7, 1))
cottage.box((SPAN + .04, .04, .04), (0, .07, HD + REACH - .01), lit(PLANK, .8), bevel=.01)
BEAM, POST_Z = 2.12, HD + REACH - .07
for side in (-1, 1):
    x = side * (SPAN / 2 - .08)
    cottage.box((.12, BEAM - .1, .12), (x, (BEAM + .1) / 2 - .03, POST_Z), POST, bevel=.022, shade=(.8, 1.05))
    cottage.box((.16, .08, .16), (x, .14, POST_Z), POST, bevel=.02)
    brace = Vector((x - side * .2, BEAM - .26, POST_Z))
    cottage.tube([Vector((x, BEAM - .4, POST_Z)), brace, Vector((x - side * .42, BEAM - .06, POST_Z))], [.025] * 3, POST, sides=4, flat=Vector((0, 0, 1)))
cottage.box((SPAN + .1, .14, .12), (0, BEAM, POST_Z), POST, bevel=.02, shade=(.8, 1))

TOP_Z, EAVE_Z = 1.0, HD + REACH + .06
FALL = atan2(.36, EAVE_Z - TOP_Z)
porch_down = Vector((0, -sin(FALL), cos(FALL)))
porch_top = Vector((-SPAN / 2 - .14, slope_at(TOP_Z) + .01, TOP_Z))
porch_slope = (EAVE_Z - TOP_Z) / cos(FALL)
cottage.shingles(porch_top, (1, 0, 0), porch_down, SPAN + .28, porch_slope, SHINGLES, width=.24, exposure=.19, lift=.05, butts=True)
cottage.box((SPAN + .28, .04, .07), porch_top + Vector((SPAN / 2 + .14, .03, .02)), lit(SHINGLES[0], .7), skip=("-y",))
porch_eave = porch_top + porch_down * porch_slope
cottage.box((SPAN + .3, .12, .03), porch_eave + Vector((SPAN / 2 + .14, -.07, -.01)), TRIM, bevel=.01, skip=("-z", "-y"), shade=(.8, 1))
porch_out = Vector((0, cos(FALL), sin(FALL)))
rake = Matrix((porch_down, porch_out, porch_down.cross(porch_out))).transposed()
for x in (-SPAN / 2 - .15, SPAN / 2 + .15):
    cottage.box((porch_slope + .02, .12, .04), porch_top + Vector((x + SPAN / 2 + .14, 0, 0)) + porch_down * porch_slope / 2 - porch_out * .04, TRIM, rake, bevel=.012, shade=(.85, 1))
cottage.box((porch_slope, .05, SPAN + .28), porch_top + Vector((SPAN / 2 + .14, 0, 0)) + porch_down * porch_slope / 2 - porch_out * .08, TRIM, rake, part="Shadow")
cottage.box((SPAN, BEAM, .12), (0, BEAM / 2, POST_Z), POST, part="Shadow")

# The bench: slats on a dark frame, a cushion and a folded blanket.
BENCH = -1.45
for z in (.12, .22):
    front.box((.86, .035, .085), HW + BENCH, .4, z - .04, PLANK, bevel=.01, skip=())
front.box((.86, .05, .03), HW + BENCH, .72, .06, PLANK, bevel=.01, skip=())
for k in range(5):
    front.box((.05, .26, .02), HW + BENCH - .3 + k * .15, .56, .065, PLANK, bevel=.006, skip=())
for side in (-1, 1):
    x = HW + BENCH + side * .43
    front.box((.05, .4, .05), x, .2, .21, POST, bevel=.01, skip=())
    front.box((.05, .76, .05), x, .38, .04, POST, bevel=.01, skip=())
    front.box((.06, .04, .26), x, .55, .04, POST, bevel=.012, skip=())
cottage.box((.26, .22, .08), front.at(HW + BENCH - .2, .53, .14), rgb(0xc77a5a), Matrix.Rotation(-.25, 4, "X") @ Matrix.Rotation(.15, 4, "Y"), bevel=.03)
cottage.box((.1, .12, .26), front.at(HW + BENCH + .43, .5, .17), rgb(0xe8dcc0), bevel=.03)

# The lantern, on a short chain from the beam.
LANTERN = Vector((-.62, 1.74, POST_Z))
cottage.tube([LANTERN + UP * .3, LANTERN + UP * .16], [.008, .008], IRON, sides=4, flat=Vector((0, 0, 1)))
cottage.box((.15, .2, .15), LANTERN, IRON, part="Lantern")
for dx, dz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
    cottage.box((.022, .21, .022), LANTERN + Vector((dx * .075, 0, dz * .075)), IRON)
cottage.box((.18, .03, .18), LANTERN - UP * .115, IRON, bevel=.008)
cottage.lathe([(.12, 0, IRON), (.03, .08, IRON), (.012, .12, lit(IRON, 1.3))], LANTERN + UP * .1, sides=4, smooth=False)

cottage.anchor("Nook", front.at(HW + 1.25, 0, .24))

# Level three: a stone chimney through the roof, capped, with a clay pot; and firewood stacked by the front wall.
cottage.layer = "Chimney"
STACK = Vector((1.6, 0, .15))
SIZE = (.6, .5)
CAP = 4.21
low = slope_at(STACK.z + SIZE[1] / 2) - .12
row = 0
while low + row * .16 < CAP - .02:
    y = low + row * .16 + .08
    shift = .07 if row % 2 else -.02
    for face, along, length in ((Vector((0, 0, 1)), Vector((1, 0, 0)), SIZE[0]), (Vector((1, 0, 0)), Vector((0, 0, -1)), SIZE[1]), (Vector((-1, 0, 0)), Vector((0, 0, 1)), SIZE[1])):
        centre = STACK + face * (SIZE[1] / 2 if face.z else SIZE[0] / 2)
        edges = [-length / 2]
        while edges[-1] < length / 2 - .05:
            edges.append(min(length / 2, edges[-1] + pick.uniform(.17, .25) + (shift if len(edges) == 1 else 0)))
        edges[-1] = length / 2
        for a, b in zip(edges, edges[1:]):
            spin = Matrix.Rotation(atan2(face.x, face.z), 4, "Y")
            cottage.box((b - a - .012, .145, .05), centre + along * (a + b) / 2 + UP * y - face * .02, pick.choice(STONES), spin,
                        bevel=.018, skip=("-z",), spread=.1, shade=(.86, 1.04))
    row += 1
cottage.box((SIZE[0] - .02, CAP - low + .1, SIZE[1] - .02), STACK + UP * ((CAP + low - .1) / 2), lit(STONES[3], .7), skip=("-y",))
cottage.box((.74, .08, .64), STACK + UP * (CAP + .04), STONES[1], bevel=.02)
cottage.lathe([(.08, 0, CLAY), (.1, .2, lit(CLAY, 1.05)), (.105, .26, lit(CLAY, 1.12)), (.105, .3, lit(CLAY, 1.12)), (.07, .3, lit(CLAY, .3)),
               (.07, .25, lit(CLAY, .2))], STACK + UP * (CAP + .08), sides=8)
cottage.box((.68, .05, .04), STACK + Vector((0, slope_at(STACK.z + SIZE[1] / 2), SIZE[1] / 2 + .015)), IRON, skip=("-z",))
cottage.box((SIZE[0], CAP - low, SIZE[1]), STACK + UP * ((CAP + low) / 2), WALL, part="Shadow")
cottage.anchor("Smoke", settle(STACK + UP * (CAP + .38)))


# A quarter of a split log lying out from the wall from `at`, its bark turned to `turn`: the round of bark behind, the
# two pale faces the axe left and the end grain facing out. The top row lies bark down, so the stack reads as split wood
# from above.
def split(at, r, reach, turn, bark):
    arc = [turn + k * pi / 6 for k in range(4)]
    ring = [Vector()] + [(front.right * cos(a) + UP * sin(a)) * r for a in arc]
    middle = at + sum(ring, Vector()) / len(ring) + front.out * reach / 2
    sides = [(ring[k], ring[(k + 1) % len(ring)], GRAIN if k in (0, len(ring) - 1) else bark) for k in range(len(ring))]
    for a, b, color in sides:
        corners = [at + a, at + b, at + b + front.out * reach, at + a + front.out * reach]
        shades = [lit(color, .82)] * 2 + [color] * 2
        if (corners[1] - corners[0]).cross(corners[2] - corners[0]).dot(sum(corners, Vector()) / 4 - middle) < 0:
            corners.reverse()
            shades.reverse()
        cottage.face(corners, shades)
    end = [at + p + front.out * reach for p in ring]
    if (end[1] - end[0]).cross(end[2] - end[0]).dot(front.out) < 0:
        end.reverse()
    cottage.face(end, [lit(GRAIN, .78)] + [GRAIN] * (len(ring) - 1))


WOOD = HW + 1.9
for row, pieces in enumerate((4, 4, 3)):
    for k in range(pieces):
        r = .1 + pick.uniform(-.01, .01)
        turn = ((2, 3, 0, 1)[(row + k) % 4] if row < 2 else 2 + k % 2) * pi / 2 + pick.uniform(-.15, .15)
        slot = front.at(WOOD + (k - (pieces - 1) / 2) * .17 + pick.uniform(-.01, .01), .065 + row * .1, .04)
        bisector = front.right * cos(turn + pi / 4) + UP * sin(turn + pi / 4)
        split(slot - bisector * .42 * r, r, .34 + pick.uniform(-.03, .03), turn, cottage.tone(BARK[(row + k) % 2], .08))
cottage.box((.82, .42, .34), front.at(WOOD, .21, .21), WALL, part="Shadow")

# Level four: a dormer in the front of the roof over the door, with a window to the loft.
cottage.layer = "Loft"
FACE, HALF, TOP, PEAK = .95, .6, 3.2, .42
loft = Wall(cottage, (-HALF, 0, FACE), (1, 0, 0))
foot = slope_at(FACE) - .05
light = (HALF - .23, foot + .14, HALF + .23, foot + .56)


def dormer(y):
    half = HALF * min(1, max(0, 1 - (y - TOP) / PEAK))
    return HALF - half, HALF + half


loft.laps([foot, *(foot + .12 + LAP * k for k in range(3)), TOP, TOP + .2, TOP + PEAK - .02], dormer, WALL, (light,))
loft.window(*light, TRIM, bars=((.5,), (.5,)), deep=.04, casing=.06, sill=.06)
for side in (-1, 1):
    x = side * HALF
    cheek = [Vector((x, foot, FACE)), Vector((x, TOP, FACE)), Vector((x, TOP, (slope_at(0) - TOP) / tan(PITCH)))]
    cottage.face(cheek if side < 0 else cheek[::-1], [lit(WALL, .82), lit(WALL, .9), lit(WALL, .7)])
    loft.box((.08, TOP - foot, .04), HALF + side * (HALF - .04), (TOP + foot) / 2, .01, TRIM, bevel=.01, shade=(.9, .8))
cottage.roof((0, TOP + PEAK, FACE + .2), (0, 0, -1), FACE + .2 - .05, HALF + .14, atan2(PEAK, HALF), SHINGLES, TRIM, widths=(.22, .22),
             exposure=.19, rakes=(True, False), fascia=.1, lift=.04, butts=True)
loft.box((.14, .14, .05), HALF, TOP + PEAK - .14, .2, TRIM, tilt=pi / 4, bevel=.012)

# A cap of two boards over the dormer's ridge, and a board over the shingle ends along each rake, so its outline still
# shows under snow.
DORMER_PITCH, RIDGE_AT = atan2(PEAK, HALF), Vector((0, TOP + PEAK, FACE + .2))
DORMER_SLOPE = (HALF + .14) / cos(DORMER_PITCH)
for side in (-1, 1):
    slope_down = Vector((side * cos(DORMER_PITCH), -sin(DORMER_PITCH), 0))
    slope_out = Vector((side * sin(DORMER_PITCH), cos(DORMER_PITCH), 0))
    lie = Matrix((Vector((0, 0, 1)), slope_out, Vector((0, 0, 1)).cross(slope_out))).transposed()
    cottage.box((FACE + .17, .03, .13), RIDGE_AT - Vector((0, 0, (FACE + .17) / 2 - .01)) + slope_down * .045 + slope_out * .065, lit(SHINGLES[1], .75), lie, bevel=.01)
    rake = Matrix((slope_down, slope_out, slope_down.cross(slope_out))).transposed()
    cottage.box((DORMER_SLOPE + .03, .07, .05), RIDGE_AT + slope_down * (DORMER_SLOPE / 2 + .015) + slope_out * .035 - Vector((0, 0, .015)), TRIM, rake, bevel=.012, shade=(.85, 1))
# The roof light, lit now from the loft under it.
cottage.face(skylight(.065), [TRIM] * 4, "Window")
cottage.box((HALF * 2, TOP - foot, .5), (0, (TOP + foot) / 2, FACE - .25), WALL, part="Shadow")

cottage.export()
