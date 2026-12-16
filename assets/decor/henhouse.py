from math import atan2

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A henhouse and its run on three tiles by two: a little board-and-batten house raised on posts at the west end, its
# pop-hole and slatted ramp opening into a wire run with a gate in its front, a nest box on the back wall and a
# shingled roof. The hens walk the run, shelter under the house in rain and go up the ramp to roost at dusk; the game
# reads the pop-hole, the ramp's foot and the dry ground under the house from the measures here.
RED = rgb(0x9c4134)
TRIM = rgb(0xf0e6d2)
POST = rgb(0x7a5a3c)
SHINGLE = (rgb(0x5d6b5f), rgb(0x6f7d6d), rgb(0x4f5c52))
WIRE = rgb(0x8d9296)
HOLE = rgb(0x1e1410)
STRAW = rgb(0xd8b866)
EARTH = rgb(0x8a7152)

# The house's footprint, the height of its floor and of its walls' top, and the pop-hole in its east wall.
X0, X1, Z0, Z1 = -1.34, -.44, -.55, .55
FLOOR, EAVE, RIDGE = .45, 1.0, 1.26
HOLE_Z, HOLE_W, HOLE_H = -.2, .2, .25
# The run's fence, its posts' height and the gate in its front.
RX, RZ, FENCE = 1.43, .91, .8
GATE = (.3, .8)

coop = Piece(61437)
pick = coop.random
middle = (X0 + X1) / 2

# The house on its four posts, its floor and the trodden earth and straw beneath it.
coop.slab([(-1.4, -.6), (.3, -.6), (.3, .6), (-1.4, .6)], .01, (0, .005, 0), EARTH,
          Matrix.Rotation(1.5708, 4, "X"), shade=(1, 1), spread=.03)
for x in (X0 + .06, X1 - .06):
    for z in (Z0 + .06, Z1 - .06):
        coop.board((.08, FLOOR, .08), (x, FLOOR / 2, z), POST, bevel=.012, wobble=.01, shade=(.7, 1))
coop.box((X1 - X0 + .04, .05, Z1 - Z0 + .04), (middle, FLOOR, (Z0 + Z1) / 2), lit(POST, 1.1), bevel=.01, shade=(.8, 1))


def wall(start, end, out, holes=()):
    # Upright boards from `start` to `end` along the wall facing `out`, battens over their joints, and none across a
    # hole (from, to, top along the wall) but a short board above it.
    start, end, out = Vector(start), Vector(end), Vector(out)
    length = (end - start).length
    along = (end - start) / length
    spin = Matrix.Rotation(atan2(out.x, out.z), 4, "Y")
    count = round(length / .12)
    for k in range(count):
        a, b = k / count * length, (k + 1) / count * length
        hole = next((h for h in holes if a < h[1] and b > h[0]), None)
        low = FLOOR + .025 if hole is None else hole[2]
        at = start + along * ((a + b) / 2)
        coop.board((b - a - .006, EAVE - low, .025), (at.x, (low + EAVE) / 2, at.z), RED, spin, bevel=.005, wobble=.008, shade=(.78, 1.04))
        if k:
            seam = start + along * a + out * .016
            coop.box((.03, EAVE - FLOOR, .012), (seam.x, (FLOOR + EAVE) / 2, seam.z), lit(RED, .92), spin, bevel=.004, skip=("-z",))


wall((X0, 0, Z1), (X1, 0, Z1), (0, 0, 1))
wall((X1, 0, Z0), (X0, 0, Z0), (0, 0, -1))
wall((X0, 0, Z0), (X0, 0, Z1), (-1, 0, 0))
hole = (HOLE_Z - HOLE_W / 2 - Z0, HOLE_Z + HOLE_W / 2 - Z0, FLOOR + HOLE_H + .025)
wall((X1, 0, Z0), (X1, 0, Z1), (1, 0, 0), holes=[hole])

# The pop-hole: dark within, framed in the trim colour, its slide door raised above it.
coop.box((.02, HOLE_H, HOLE_W + .04), (X1 - .02, FLOOR + .025 + HOLE_H / 2, HOLE_Z), HOLE, weather=False, spread=0)
for z in (HOLE_Z - HOLE_W / 2 - .02, HOLE_Z + HOLE_W / 2 + .02):
    coop.box((.03, HOLE_H + .05, .035), (X1 + .012, FLOOR + .025 + HOLE_H / 2, z), TRIM, bevel=.006)
coop.box((.03, .035, HOLE_W + .09), (X1 + .012, FLOOR + HOLE_H + .045, HOLE_Z), TRIM, bevel=.006)
coop.board((.018, .2, HOLE_W + .02), (X1 + .032, FLOOR + HOLE_H + .17, HOLE_Z), lit(RED, 1.15), bevel=.004, wobble=.01)

# The keeper's door in the front wall: ledged boards with a Z brace, a trim frame and a turn button.
door = (-1.1, -.78)
for k in range(3):
    x = door[0] + (k + .5) * (door[1] - door[0]) / 3
    coop.board(((door[1] - door[0]) / 3 - .005, .44, .02), (x, .74, Z1 + .03), lit(TRIM, .95), bevel=.004, wobble=.006)
for y in (.6, .88):
    coop.box((door[1] - door[0], .05, .018), ((door[0] + door[1]) / 2, y, Z1 + .048), lit(TRIM, .85), bevel=.004)
coop.beam((door[0] + .03, .62, Z1 + .05), (door[1] - .03, .86, Z1 + .05), (.045, .016), lit(TRIM, .85), bevel=.004)
coop.box((.024, .06, .016), (door[1] - .04, .74, Z1 + .06), IRON, bevel=.004)

# Corner boards and the gable ends, each with a little wire vent under its peak.
for x in (X0, X1):
    for z in (Z0, Z1):
        coop.box((.05, EAVE - FLOOR, .05), (x, (FLOOR + EAVE) / 2, z), TRIM, bevel=.008)
for z, side in ((Z0 - .005, -1), (Z1 + .005, 1)):
    half = (X1 - X0) / 2 + .02
    coop.slab([(-half, 0), (half, 0), (0, RIDGE - EAVE + .02)], .025, (middle, EAVE, z), lit(RED, 1.05), spread=.04)
    coop.box((.16, .07, .01), (middle, EAVE + .07, z + side * .014), HOLE, weather=False, spread=0)
    for k in range(4):
        coop.box((.006, .07, .006), (middle - .06 + k * .04, EAVE + .07, z + side * .02), WIRE, weather=False, spread=0)

coop.roof((middle, RIDGE, Z0 - .1), (0, 0, 1), Z1 - Z0 + .2, (X1 - X0) / 2 + .07, .5, SHINGLE, TRIM, widths=(.22, .22),
          exposure=.16, fascia=.07)

# The nest box on the back wall, its lid sloping down and hinged on iron straps.
nest = Z0 - .15
coop.box((.56, .28, .28), (middle, FLOOR + .2, nest), RED, bevel=.008, shade=(.8, 1.02))
coop.box((.6, .025, .33), (middle, FLOOR + .36, nest - .01), lit(TRIM, .92), Matrix.Rotation(-.18, 4, "X"), bevel=.006)
for x in (middle - .18, middle + .18):
    coop.box((.03, .006, .2), (x, FLOOR + .375, nest + .03), IRON, Matrix.Rotation(-.18, 4, "X"), weather=False)
coop.board((.5, .05, .04), (middle, FLOOR + .05, nest + .1), POST, bevel=.008)

# The ramp from the pop-hole down to the run, cleated for the hens' feet.
top, foot = Vector((X1 + .02, FLOOR + .02, HOLE_Z)), Vector((.12, .02, HOLE_Z))
coop.beam(top, foot, (.025, .22), lit(POST, 1.15), bevel=.005, wobble=.004)
rise = (top - foot).normalized()
for k in range(1, 7):
    at = foot.lerp(top, k / 7) + Vector((rise.y, -rise.x, 0)) * .018
    coop.box((.025, .015, .2), at, lit(POST, .9), Matrix.Rotation(atan2(rise.y, rise.x), 4, "Z"), bevel=.004)

# The run: posts, a top rail and a kick board, wire mesh between them and a braced gate in the front.
posts = [(x, z) for x in (-RX, -RX / 2, 0, RX / 2, RX) for z in (-RZ, RZ)] + [(x, 0) for x in (-RX, RX)]
for x, z in posts:
    coop.board((.07, FENCE + .04, .07), (x, (FENCE + .04) / 2, z), POST, bevel=.01, wobble=.012, shade=(.72, 1.05))
sides = [((-RX, -RZ), (RX, -RZ)), ((RX, -RZ), (RX, RZ)), ((RX, RZ), (-RX, RZ)), ((-RX, RZ), (-RX, -RZ))]
for (ax, az), (bx, bz) in sides:
    coop.beam((ax, FENCE, az), (bx, FENCE, bz), (.06, .04), lit(POST, 1.08), bevel=.008, wobble=.004)
    coop.beam((ax, .05, az), (bx, .05, bz), (.1, .025), lit(POST, .85), bevel=.006, wobble=.004)
    a, b = Vector((ax, 0, az)), Vector((bx, 0, bz))
    length = (b - a).length
    across = Matrix.Rotation(atan2(b.x - a.x, b.z - a.z), 4, "Y")
    for k in range(1, round(length / .1)):
        at = a.lerp(b, k * .1 / length)
        if az == bz == RZ and GATE[0] - .02 < at.x < GATE[1] + .02:
            continue
        coop.box((.006, FENCE - .1, .006), (at.x, (FENCE + .1) / 2, at.z), WIRE, across, skip=("+y", "-y"), weather=False, spread=.02)
    for y in (.2, .35, .5, .65):
        coop.box((.006, .006, length), ((a + b) / 2 + Vector((0, y, 0))), WIRE, across, skip=("+z", "-z"), weather=False, spread=.02)

for x in GATE:
    coop.box((.05, FENCE - .02, .05), (x, (FENCE - .02) / 2 + .01, RZ + .03), lit(TRIM, .9), bevel=.008)
for y in (.12, FENCE - .06):
    coop.box((GATE[1] - GATE[0], .05, .035), ((GATE[0] + GATE[1]) / 2, y, RZ + .03), lit(TRIM, .9), bevel=.008)
coop.beam((GATE[0] + .03, .14, RZ + .05), (GATE[1] - .03, FENCE - .08, RZ + .05), (.04, .02), lit(TRIM, .82), bevel=.004)
coop.box((.03, .03, .05), (GATE[1] - .04, .45, RZ + .06), IRON, bevel=.006)

# Straw scattered by the ramp and a dust bath worked into the earth, and a low log perch across the run.
for k in range(26):
    at = Vector((pick.uniform(-.3, 1.2), .012, pick.uniform(-.8, .8)))
    coop.box((pick.uniform(.06, .13), .006, .008), at, lit(STRAW, pick.uniform(.85, 1.1)), Matrix.Rotation(pick.uniform(0, 3.14), 4, "Y"),
             weather=False, spread=.05)
coop.slab([(.0, -.17), (.22, -.12), (.26, .1), (.05, .18), (-.18, .1), (-.2, -.1)], .01, (.85, .008, -.45), lit(EARTH, 1.12),
          Matrix.Rotation(1.5708, 4, "X"), shade=(1, 1), spread=.05)
coop.beam((.5, .2, .55), (1.4, .21, .55), (.08, .07), lit(POST, 1.05), bevel=.025, wobble=.01)
for x in (.55, 1.35):
    coop.board((.06, .2, .06), (x, .1, .55), lit(POST, .85), bevel=.01)

coop.export()
