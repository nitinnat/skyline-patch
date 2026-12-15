import importlib.util
import sys
from math import cos, pi, sin, tau
from pathlib import Path

from mathutils import Matrix, Vector

ASSETS = Path(__file__).resolve().parents[1]


def borrow(name, path):
    spec = importlib.util.spec_from_file_location(name, ASSETS / path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


decor = borrow("decor_kit", "decor/kit.py")
buildings = decor.buildings
UP = buildings.UP
lit, mix, rgb = buildings.lit, buildings.mix, buildings.rgb
CLAY = [rgb(c) for c in (0xc0704a, 0xb4603f, 0xbd6c49, 0xa8573a)]
TIN = rgb(0xa7b0b2)


def spun(angle, axis="Y"):
    return Matrix.Rotation(angle, 4, axis)


# Handling indoors: no weather, only a faint wash of lighter and darker patches, and dust darkening the few inches
# nearest the floor, so no large face reads as one flat colour.
def handled(color, p):
    low = max(0, 1 - p.y / .12) ** 1.5
    wash = 1 + .045 * (sin(19 * p.x + 7 * p.y) * sin(13 * p.z - 11 * p.y) + .5 * sin(5 * p.x + 3 * p.z + 9 * p.y))
    return lit(color, wash * (1 - .12 * low))


# The fittings built into a room, in the room's own frame: x along its north wall, y up from the floor, z out from that
# wall towards the camera, with the plan's origin at its north-west corner. `Body` is drawn matte, `Gloss` glazed, `Lamp`
# is a shade the game lights at dusk, `Ember` the bed of a fire and each `Flame<n>` a clump of its flames that flickers
# on its own. Parts made while a `layer` is set are the fittings of one home level, which the game shows or hides whole.
class Room(decor.Piece):
    def surface(self, vertices, faces, colors, part="Body", smooth=False, weather=True):
        if weather and part in ("Body", "Gloss"):
            colors = [handled(color, Vector(p)) for color, p in zip(colors, vertices)]
        buildings.Building.surface(self, vertices, faces, colors, part, smooth, weather=False)

    # A flat shape lying on the floor or another top at height `y`: the polygon `outline` in x and z, seen from above.
    def flat(self, outline, y, color, part="Body"):
        corners = [Vector((x, y, z)) for x, z in outline]
        if (corners[1] - corners[0]).cross(corners[2] - corners[0]).y < 0:
            corners.reverse()
        self.face(corners, [color] * len(corners), part)

    # A round bar from `a` to `b` of `radius`, closed at both ends.
    def rod(self, a, b, radius, color, sides=6, part="Body"):
        a, b = Vector(a), Vector(b)
        flat = UP if abs((b - a).normalized().y) < .9 else Vector((1, 0, 0))
        self.tube([a, b], [radius, radius], color, sides=sides, part=part, flat=flat)

    # A sawn log from `a` to `b`: bark round it, pale end grain with a darker ring at each end.
    def log(self, a, b, radius, bark, grain):
        a, b = Vector(a), Vector(b)
        along = (b - a).normalized()
        self.tube([a, (a + b) / 2 + UP * .006, b], [radius, radius * 1.04, radius * .96], bark, sides=7, spread=.1)
        for end, out in ((a, -along), (b, along)):
            for k, (r, tone) in enumerate(((radius * .93, lit(grain, .8)), (radius * .62, grain))):
                self.disc(end + out * (.003 + .002 * k), out, r, tone, sides=7)

    # A flat round facing `out`, centred at `at`.
    def disc(self, at, out, radius, color, sides=10, part="Body"):
        at, out = Vector(at), Vector(out).normalized()
        side = out.cross(UP if abs(out.y) < .9 else Vector((1, 0, 0))).normalized()
        up = side.cross(out)
        ring = [at + radius * (cos(tau * k / sides) * side + sin(tau * k / sides) * up) for k in range(sides)]
        if (ring[1] - ring[0]).cross(ring[2] - ring[0]).dot(out) < 0:
            ring.reverse()
        self.face(ring, [lit(color, .92 + .12 * sin(tau * k / sides + .8)) for k in range(sides)], part, weather=False)

    # A shaker door or drawer front on the face z = `z`: a slab with a frame of stiles and rails proud of its panel.
    def front(self, x0, y0, x1, y1, z, color, rail=.06):
        cx, cy, w, h = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
        self.box((w, h, .022), (cx, cy, z + .011), lit(color, .94), bevel=.006, shade=(.92, 1.04))
        rail = min(rail, h / 3)
        for x in (x0 + rail / 2, x1 - rail / 2):
            self.box((rail, h, .014), (x, cy, z + .029), color, bevel=.005, skip=("-z",), shade=(.95, 1.05))
        for y in (y0 + rail / 2, y1 - rail / 2):
            self.box((w - 2 * rail, rail, .014), (cx, y, z + .029), lit(color, 1.03), bevel=.005, skip=("-z",))

    # A brass knob standing out of the face z = `z` at x, y.
    def knob(self, x, y, z, color, size=.022):
        self.tube([(x, y, z), (x, y, z + size * .8), (x, y, z + size * 1.2), (x, y, z + size * 1.5)],
                  [size * .35, size * .4, size, size * .6], color, sides=6, part="Gloss", flat=UP)

    # A terracotta pot standing at `at`, `radius` across its rim: a rolled rim over a tapered wall, hollow to a dark
    # inside; `stack` of them nested one in the next, or a single one holding `soil`.
    def terracotta(self, at, radius, stack=1, soil=None, sides=14):
        x, y, z = at
        tall = radius * 1.3
        for k in range(stack):
            color = self.tone(CLAY[(k + int(x * 7 + z * 3)) % len(CLAY)], .05)
            foot = y + k * tall * .3
            rim = lit(color, 1.08)
            inside = [(radius * .92, foot + tall * .92, soil), (radius * .05, foot + tall * .92, soil)] if soil and k == stack - 1 else \
                [(radius * .76, foot + tall * .35, lit(color, .45))]
            self.lathe([(radius * .66, foot, lit(color, .78)), (radius * .9, foot + tall * .78, color), (radius * 1.05, foot + tall * .8, rim),
                        (radius * 1.07, foot + tall * .96, lit(rim, 1.04)), (radius * 1.02, foot + tall, rim), (radius * .92, foot + tall, lit(color, .7)),
                        *inside], (x, 0, z), sides=sides)

    # A sack of sacking `size` across standing on `at` and turned by `turn`: a squarish, slumped body bulging at its belly,
    # its neck rolled down into a cuff over what it holds (`fill`), a stitched seam up one side and, if given, a printed
    # band across its front.
    def sack(self, at, size, color, fill=None, turn=0, band=None):
        pick = self.random
        w, h, d = size
        place = Matrix.Translation(Vector(at)) @ spun(turn)
        slump = pick.uniform(-.05, .05) * w
        profile = ((0, .84, .7), (.05, .97, .78), (.3, 1.04, .92), (.62, 1.0, 1.0), (.8, .9, 1.02), (.86, .92, 1.12), (.94, .95, 1.16),
                   (1, .88, 1.05), (.97, .8, .75))
        if fill:
            profile += ((.95, .72, None), (.96, .02, None))
        sides = 14
        vertices, colors, faces = [], [], []
        for k, (t, r, tone) in enumerate(profile):
            for i in range(sides):
                a = tau * i / sides
                c, s = cos(a), sin(a)
                square = (abs(c) ** 3 + abs(s) ** 3) ** (-1 / 3)
                lump = 1 + (pick.uniform(-.07, .07) if 0 < k < 7 else 0)
                vertices.append(place @ Vector((c * square * w / 2 * r * lump + slump * t * t, t * h * (1 - .06 * max(0, c)), s * square * d / 2 * r * lump)))
                colors.append(lit(fill, 1 + pick.uniform(-.12, .12)) if tone is None else lit(color, tone * (1 + pick.uniform(-.04, .04))))
                if k:
                    a0, b0 = k * sides + i, k * sides + (i + 1) % sides
                    faces.append((a0, b0, b0 - sides, a0 - sides))
        faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
        self.surface(vertices, faces, colors, smooth=True)
        for k in range(7):
            t = .1 + k * .1
            self.box((.006, .03, .012), place @ Vector((w / 2 * 1.03 * (1 if t < .7 else .95), t * h, 0)), lit(color, .55),
                     spun(turn) @ spun(.5, "Z"), spread=0)
        if band:
            self.box((w * .78, h * .16, .008), place @ Vector((0, h * .5, d / 2 * 1.035)), band, spun(turn), bevel=.003, spread=.02)
            self.box((w * .4, h * .05, .01), place @ Vector((0, h * .5, d / 2 * 1.04)), lit(band, 1.5), spun(turn), spread=0)

    # A woven basket `size` across standing at `at`: rows of reeds round upright stakes, each row its own tone, flaring a
    # little to a rolled rim, with a hand hole at each end and, if given, what it holds heaped in it.
    def basket(self, at, size, color, fill=None):
        x, y, z = at
        w, h, d = size
        rows = max(3, round(h / .04))
        self.box((w * .96, .012, d * .96), (x, y + .006, z), lit(color, .75), skip=("-y",), spread=.02)
        for k in range(rows):
            grow = 1 + .07 * (k + .5) / rows
            yk = y + (k + .5) * h / rows
            tone = lit(color, (.88 + .16 * (k % 2)) * (1 + self.random.uniform(-.03, .03)))
            for side in (-1, 1):
                self.box((w * grow, h / rows * .86, .014), (x, yk, z + side * d * grow / 2), tone, bevel=.004, spread=.03)
                if k < rows - 2:
                    self.box((.014, h / rows * .86, d * grow), (x + side * w * grow / 2, yk, z), tone, bevel=.004, spread=.03)
        for side in (-1, 1):
            for end in (-1, 1):
                self.box((.014, h * 2 / rows, d * .3), (x + side * w * 1.07 / 2, y + h * (1 - 1 / rows), z + end * d * .37), lit(color, .95),
                         bevel=.004)
        for u in range(1, 6):
            for side in (-1, 1):
                self.box((.01, h * .96, .018), (x - w / 2 + u * w / 6, y + h / 2, z + side * (d * 1.035 / 2 + .004)), lit(color, .8), spread=.02)
        rim = [Vector((x + sx * w * 1.07 / 2, y + h, z + sz * d * 1.07 / 2)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        self.tube(rim + rim[:2], [.012] * 6, lit(color, 1.1), sides=5, spread=0)
        if fill:
            fill(x, y + h * .8, z, w * .92, d * .92)

    # A slatted crate of sawn boards `size` across standing at `at`: a post in each corner, slats along each side with
    # gaps between, and a slatted floor.
    def crate(self, at, size, color, slats=3):
        x, y, z = at
        w, h, d = size
        for sx in (-1, 1):
            for sz in (-1, 1):
                self.board((.045, h, .045), (x + sx * (w / 2 - .022), y + h / 2, z + sz * (d / 2 - .022)), lit(color, .9), wobble=.004)
        gap = h / slats
        for k in range(slats):
            yk = y + gap * (k + .5)
            for side in (-1, 1):
                self.board((w, gap * .72, .016), (x, yk, z + side * (d / 2 + .008)), color, wobble=.01)
                self.board((.016, gap * .72, d), (x + side * (w / 2 + .008), yk, z), color, wobble=.01)
        for k in range(3):
            self.board((w - .02, .014, d / 3 - .012), (x, y + .02, z - d / 3 + k * d / 3), lit(color, .8), wobble=.005)

    # A galvanised watering can standing at `at`, its spout reaching towards `side` (1 to the east, -1 to the west): a
    # banded drum, a long spout with a rose, a bow handle over its top and a grip at its back.
    def can(self, at, side=1, color=None):
        x, y, z = at
        tin = color or TIN
        self.lathe([(.1, y, lit(tin, .8)), (.108, y + .015, tin), (.11, y + .03, lit(tin, 1.15)), (.11, y + .045, tin), (.11, y + .17, lit(tin, 1.05)),
                    (.112, y + .185, lit(tin, 1.2)), (.1, y + .21, tin), (.055, y + .225, lit(tin, .9)), (.055, y + .245, lit(tin, 1.1)),
                    (.04, y + .245, lit(tin, .5))], (x, 0, z), sides=16, part="Gloss")
        foot, tip = Vector((x + side * .09, y + .05, z)), Vector((x + side * .34, y + .3, z))
        self.tube([foot, foot.lerp(tip, .5), tip], [.022, .016, .013], tin, sides=7, part="Gloss", flat=Vector((0, 0, 1)))
        out = (tip - foot).normalized()
        self.tube([tip, tip + out * .025, tip + out * .045], [.016, .03, .034], lit(tin, 1.1), sides=9, part="Gloss", flat=Vector((0, 0, 1)))
        self.disc(tip + out * .046, out, .03, lit(tin, .75), sides=9, part="Gloss")
        self.tube([(x - side * .1, y + .2, z), (x - side * .07, y + .31, z), (x + side * .04, y + .31, z), (x + side * .05, y + .24, z)],
                  [.011] * 4, tin, sides=6, part="Gloss", flat=Vector((0, 0, 1)))
        self.tube([(x - side * .11, y + .17, z), (x - side * .17, y + .12, z), (x - side * .11, y + .06, z)], [.01] * 3, tin, sides=6, part="Gloss",
                  flat=Vector((0, 0, 1)))

    # A galvanised bucket standing at `at`, `radius` across its mouth, with ribs round it and a wire bail.
    def bucket(self, at, radius, tall, fill=None):
        x, y, z = at
        rings = [(radius * .78, y, lit(TIN, .75))]
        for t in (.08, .3, .34, .66, .7, .96):
            rings.append((radius * (.8 + .2 * t) * (1.03 if t in (.34, .7) else 1), y + tall * t, lit(TIN, 1.18 if t in (.34, .7) else 1)))
        rings += [(radius * 1.04, y + tall, lit(TIN, 1.25)), (radius * .96, y + tall, lit(TIN, .8))]
        rings += [(radius * .94, y + tall * .82, fill), (radius * .05, y + tall * .82, fill)] if fill else [(radius * .8, y + tall * .2, lit(TIN, .4))]
        self.lathe(rings, (x, 0, z), sides=16, part="Gloss")
        self.tube([(x - radius, y + tall * .9, z)] + [(x - radius * cos(pi * k / 6), y + tall + radius * .7 * sin(pi * k / 6), z) for k in range(1, 6)]
                  + [(x + radius, y + tall * .9, z)], [.006] * 7, lit(TIN, .8), sides=4, part="Gloss", flat=Vector((0, 0, 1)))

    # A plant sculpted by `grow` on the plants' own sculptor, which draws with z up, set at `at` and turned by `turn`.
    def grown(self, grow, at, turn=0.):
        plant = decor.plants.Plant()
        grow(plant)
        place = Matrix.Translation(Vector(at)) @ spun(turn)
        points = [place @ Vector((v.x, v.z, -v.y)) for v in plant.vertices]
        faces = [face if (points[face[1]] - points[face[0]]).cross(points[face[-1]] - points[face[0]]).y >= 0 else face[::-1]
                 for face in plant.faces]
        self.surface(points, faces, plant.pigments, smooth=True, weather=False)
