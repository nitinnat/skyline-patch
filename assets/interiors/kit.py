import importlib.util
import sys
from math import cos, sin, tau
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
