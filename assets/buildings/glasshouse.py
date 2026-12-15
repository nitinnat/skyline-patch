from math import atan2, hypot, pi

from mathutils import Matrix, Vector

from kit import lit, rgb

FRAME = rgb(0xf4f2ea)
SILL = rgb(0xd8d0c0)
GUTTER = rgb(0x59605d)
POST, BAR = .08, .035
# How far apart the main posts stand, about; each bay between them is split again by a slim glazing bar.
BAY = .95


def stops(length):
    bays = max(2, round(length / BAY))
    return [-length / 2 + k * length / bays for k in range(bays + 1)]


# The frame and glass of a glasshouse on `house` (a building or a room), in the plan of
# `frontend/src/greenhouse/glasshouse.ts`: the middle of its floor at `at`, `w` by `d` between its wall lines, glazed
# from a knee wall `wall` thick and `knee` tall up to the eaves and over a ridged roof, with a doorway `door` wide at
# `door_x` in the south wall, framed from `floor` up to `door_top`. Chamfered white posts and glazing bars, a rail
# across every wall, a stone coping on the knee wall, eaves with gutters, rafters up to a ridge with cresting and a
# turned finial at each gable are the Body; the panes between them are `Glass`. Cut away, the south wall and roof the
# camera looks in through are bare glass. With `hull`, the posts, rafters and ridge also cast the building's shadow.
def glasshouse(house, at, w, d, knee, eave, ridge, wall, door_x, door, door_top, floor, cutaway=False, hull=False):
    at = Vector(at)
    rail = knee + (eave - knee) * .55
    xs, zs = stops(w), stops(d)

    def roof_at(z):
        return eave + (ridge - eave) * (1 - abs(z) / (d / 2))

    def in_door(x, margin):
        return abs(x - door_x) < door / 2 + margin

    def piece(size, centre, color=FRAME, spin=Matrix(), bevel=.01, cast=False):
        house.box(size, at + Vector(centre), color, spin, bevel=bevel, shade=(.9, 1.04), spread=.025)
        if cast and hull:
            house.box(size, at + Vector(centre), color, spin, part="Shadow")

    def upright(x, z, size, low, high, cast=False):
        piece((size, high - low, size), (x, (low + high) / 2, z), bevel=size * .16, cast=cast)

    def along_x(a, b, y, z, tall, deep, color=FRAME, bevel=.008, cast=False):
        piece((b - a, tall, deep), ((a + b) / 2, y, z), color, bevel=bevel, cast=cast)

    def along_z(a, b, y, x, tall, deep, color=FRAME, bevel=.008, cast=False):
        piece((deep, tall, b - a), (x, y, (a + b) / 2), color, bevel=bevel, cast=cast)

    def pane(corners):
        house.face([at + Vector(c) for c in corners], [FRAME] * len(corners), part="Glass", weather=False)

    south_spans = [(-w / 2, door_x - door / 2), (door_x + door / 2, w / 2)]
    for z in (-d / 2, d / 2):
        south = z > 0
        bare = south and cutaway
        for k, x in enumerate(xs):
            if bare:
                break
            if not south or not in_door(x, .08):
                upright(x, z, POST, knee, eave, cast=True)
            if k < len(xs) - 1:
                half = (x + xs[k + 1]) / 2
                if not south or not in_door(half, .04):
                    upright(half, z, BAR, knee, eave)
        for a, b in south_spans if south else [(-w / 2, w / 2)]:
            if not bare:
                along_x(a, b, rail, z, .04, .05)
            along_x(a - (.06 if a == -w / 2 else 0), b + (.06 if b == w / 2 else 0), knee + .025, z, .05, wall + .08, SILL, bevel=.014)
        if bare:
            continue
        along_x(-w / 2 - POST / 2, w / 2 + POST / 2, eave, z, POST, POST, cast=True)
        along_x(-w / 2 - .08, w / 2 + .08, eave - .02, z + (.09 if south else -.09), .07, .09, GUTTER, bevel=.018)
    for x in (-w / 2, w / 2):
        for k, z in enumerate(zs):
            if 0 < k < len(zs) - 1:
                upright(x, z, POST, knee, roof_at(z), cast=True)
            if k < len(zs) - 1:
                half = (z + zs[k + 1]) / 2
                upright(x, half, BAR, knee, roof_at(half))
        along_z(-d / 2, d / 2, rail, x, .04, .05)
        along_z(-d / 2, d / 2, eave, x, .05, .05)
        along_z(-d / 2 - .06, d / 2 + .06, knee + .025, x, .05, wall + .08, SILL, bevel=.014)
    for side in (-1, 1):
        upright(door_x + side * door / 2, d / 2, POST, floor, door_top, cast=True)
    along_x(door_x - door / 2, door_x + door / 2, door_top, d / 2, .07, POST)

    slope = hypot(d / 2, ridge - eave)
    pitch = atan2(ridge - eave, d / 2)
    for x in xs:
        for end in (-1,) if cutaway else (-1, 1):
            piece((.06, .06, slope), (x, (eave + ridge) / 2, end * d / 4), spin=Matrix.Rotation(end * pitch, 4, "X"), cast=True)
    along_x(-w / 2 - .1, w / 2 + .1, ridge + .02, 0, .09, .1, cast=True)
    x = -w / 2 + .15
    while x < w / 2 - .1:
        piece((.022, .1, .022), (x, ridge + .11, 0), bevel=0)
        piece((.05, .05, .018), (x, ridge + .13, 0), spin=Matrix.Rotation(pi / 4, 4, "Z"), bevel=0)
        x += .22
    along_x(-w / 2, w / 2, ridge + .165, 0, .02, .025, bevel=0)
    for end in (-1, 1):
        x = end * (w + .2) / 2
        upright(x, 0, .05, ridge + .02, ridge + .24)
        house.lathe([(.035, ridge + .24, FRAME), (.05, ridge + .27, FRAME), (.058, ridge + .3, lit(FRAME, 1.02)), (.04, ridge + .34, FRAME),
                     (.014, ridge + .36, FRAME), (.022, ridge + .38, FRAME), (.004, ridge + .45, FRAME)], at + Vector((x, 0, 0)), sides=8)

    pane([(-w / 2, knee, -d / 2), (w / 2, knee, -d / 2), (w / 2, eave, -d / 2), (-w / 2, eave, -d / 2)])
    for a, b in south_spans:
        pane([(a, knee, d / 2), (b, knee, d / 2), (b, eave, d / 2), (a, eave, d / 2)])
    pane([(door_x - door / 2, door_top, d / 2), (door_x + door / 2, door_top, d / 2), (door_x + door / 2, eave, d / 2), (door_x - door / 2, eave, d / 2)])
    for x in (-w / 2, w / 2):
        pane([(x, knee, d / 2), (x, knee, -d / 2), (x, eave, -d / 2), (x, ridge, 0), (x, eave, d / 2)])
    for end in (-1, 1):
        pane([(-w / 2, eave, end * d / 2), (w / 2, eave, end * d / 2), (w / 2, ridge, 0), (-w / 2, ridge, 0)])
