import importlib.util
import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bmesh
from mathutils import Matrix, Vector

ASSETS = Path(__file__).resolve().parents[1]


def borrow(name, path):
    spec = importlib.util.spec_from_file_location(name, ASSETS / path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


interiors = borrow("interiors_kit", "interiors/kit.py")
decor = interiors.decor
plants = decor.plants
species = decor.species
UP = interiors.UP
lit, mix, rgb, spun = interiors.lit, interiors.mix, interiors.rgb, interiors.spun

# The floor boards' top, which every piece stands on; what is below it is hidden in the boards.
FLOOR = .05

# The cottage fittings' own woods and metals, so a bought piece stands as one set with them.
OAK = rgb(0xa87b52)
HONEY = rgb(0xc4915a)
WALNUT = rgb(0x6b4a32)
PINE = rgb(0xcda477)
DARK = rgb(0x5c4130)
BRASS = rgb(0xc9a15a)
IRON = rgb(0x34302e)
CREAM = rgb(0xf3ece0)
LINEN = rgb(0xe4d7bd)
OATMEAL = rgb(0xd3c2a0)
RUST = rgb(0xa65d43)
MUSTARD = rgb(0xc99f4a)
SAGE = rgb(0x8fa38a)
DUSK = rgb(0x7f93a3)
CLAY = rgb(0xb4603f)
BOOKS = [rgb(c) for c in (0x8c5a46, 0x5f7468, 0xc2a36b, 0x6d6f8a, 0xa8806b, 0x4f5f58, 0xd8c7a0, 0x9b6b4f, 0x7d8b6a)]


# One piece of furniture in the game's frame: x to the right, y up, z out of its front, the middle of its footprint at
# the origin and the floor boards' top at FLOOR. Its parts are those of the room's fittings, and `Flat` is painted like
# the Body but casts no shadow: a rug, a painted canvas. A picture or curtains has its back on the wall at z = 0.
class Piece(interiors.Room):
    # A shape turned about the axis out of the wall through `at`, or about that axis turned by `spin`: rings of
    # (radius, depth, colour) from the wall out, lighter towards the top, closed at its front if `cap`.
    def roundel(self, rings, at, sides=24, part="Body", spin=Matrix(), cap=True):
        place = Matrix.Translation(Vector(at)) @ spin.to_4x4()
        vertices, colors, faces = [], [], []
        for k, (radius, depth, color) in enumerate(rings):
            for i in range(sides):
                angle = tau * (i + .5) / sides
                vertices.append(place @ Vector((radius * cos(angle), -radius * sin(angle), depth)))
                colors.append(lit(color, .92 - .12 * sin(angle - .5)))
                if k:
                    a, b = k * sides + i, k * sides + (i + 1) % sides
                    faces.append((a, b, b - sides, a - sides))
        if cap:
            faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
        self.surface(vertices, faces, colors, part, smooth=True)

    # A mug `tall` hanging by its handle from a brass hook screwed in under `at`, tipped as its weight leaves it.
    def hung_mug(self, at, color, tall=.075, radius=.031):
        at = Vector(at)
        self.tube([at, at - Vector((0, .016, 0)), at + Vector((.009, -.027, 0)), at + Vector((.017, -.02, 0))], [.003] * 4, BRASS, sides=4,
                  part="Gloss", flat=Vector((0, 0, 1)))
        spin = spun(1.95, "Z") @ spun(-pi / 2, "X")
        foot = at + Vector((.009, -.024, 0)) - spin.to_3x3() @ Vector((radius + .02, 0, tall * .55))
        self.roundel([(radius * .84, 0, lit(color, .85)), (radius * .96, .008, color), (radius * 1.05, tall, lit(color, 1.05)),
                      (radius * .95, tall, color), (radius * .88, .014, lit(color, .55))], foot, sides=12, part="Gloss", spin=spin)
        grip = [(radius * .98, 0, tall * .28), (radius + .018, 0, tall * .32), (radius + .02, 0, tall * .78), (radius * 1.02, 0, tall * .84)]
        self.tube([foot + spin.to_3x3() @ Vector(p) for p in grip], [.005] * 4, color, sides=5, part="Gloss", spread=0,
                  flat=spin.to_3x3() @ Vector((0, 1, 0)))

    # A throw folded over a rolled arm or a rail whose middle is at `roll`: a cloth along `path` in x and y, from z0 to
    # z1, rippled along its length and seen from both sides.
    def throw(self, path, roll, z0, z1, color, cols=10):
        points, colors = [], []
        for k, p in enumerate(path):
            ahead = path[min(k + 1, len(path) - 1)] - path[max(k - 1, 0)]
            out = Vector((ahead.y, -ahead.x)).normalized()
            for c in range(cols + 1):
                s = c / cols
                ripple = .008 * sin(s * tau * 2.5 + k * .7) * (1 if 1 < k < len(path) - 1 else .4)
                points.append(Vector((p.x + out.x * ripple, p.y + out.y * ripple, z0 + (z1 - z0) * s)))
                colors.append(lit(color, .9 + .14 * sin(s * tau * 2.5 + k * .7) - .02 * (k % 2)))
        faces = [(k * (cols + 1) + c, k * (cols + 1) + c + 1, (k + 1) * (cols + 1) + c + 1, (k + 1) * (cols + 1) + c)
                 for k in range(len(path) - 1) for c in range(cols)]
        faces = [f if (points[f[1]] - points[f[0]]).cross(points[f[3]] - points[f[0]]).dot(Vector((points[f[0]].x - roll.x, points[f[0]].y - roll.y, 0))) > 0
                 else f[::-1] for f in faces]
        self.surface(points, faces, colors, smooth=True)
        self.surface(points, [f[::-1] for f in faces], [lit(c, .75) for c in colors], smooth=True)

    # A soft upholstered block `size` across, centred at `at`: rounded at its edges, its top and bottom swelling by
    # `puff` in the middle, and darker into the creases along its edges.
    def cushion(self, size, at, color, spin=Matrix(), round=.04, puff=.02):
        mesh = bmesh.new()
        bmesh.ops.create_cube(mesh, size=1)
        bmesh.ops.scale(mesh, vec=Vector(size), verts=mesh.verts)
        bmesh.ops.bevel(mesh, geom=list(mesh.edges), offset=round, segments=3, affect="EDGES", profile=.5, clamp_overlap=True)
        mesh.verts.index_update()
        hx, hy, hz = (s / 2 for s in size)
        place = Matrix.Translation(Vector(at)) @ spin.to_4x4()
        color = self.tone(color, .04)
        points, colors = [], []
        for v in mesh.verts:
            x, y, z = v.co
            u, w = min(1, abs(x) / hx), min(1, abs(z) / hz)
            swell = puff * (1 - u * u) * (1 - w * w)
            p = Vector((x, y + (swell if y > 0 else -swell * .4), z))
            edge = max(u, w, abs(y) / hy)
            points.append(place @ p)
            colors.append(lit(color, (.86 + .16 * (y / hy + 1) / 2) * (1 - .16 * max(0, edge - .86) / .14)))
        self.surface(points, [tuple(v.index for v in f.verts) for f in mesh.faces], colors, smooth=True)
        mesh.free()

    # A welted seam: a thin cord round the closed loop `path`.
    def piping(self, path, color, radius=.007, flat=UP):
        path = [Vector(p) for p in path]
        path += path[:2]
        self.tube(path, [radius] * len(path), lit(color, .9), sides=4, flat=flat, spread=0)

    # The rounded loop round a cushion's face at height `y`, inset `inset` from its edges `size` across, centred at `at`.
    def seam(self, size, at, y, color, spin=Matrix(), inset=.012, steps=6):
        hx, hz = size[0] / 2 - inset, size[2] / 2 - inset
        r = min(hx, hz) * .35
        corners = ((hx - r, hz - r, 0), (-hx + r, hz - r, pi / 2), (-hx + r, -hz + r, pi), (hx - r, -hz + r, 3 * pi / 2))
        place = Matrix.Translation(Vector(at)) @ spin.to_4x4()
        loop = [place @ Vector((cx + r * cos(a0 + pi / 2 * k / steps), y, cz + r * sin(a0 + pi / 2 * k / steps)))
                for cx, cz, a0 in corners for k in range(steps + 1)]
        self.piping(loop, color, flat=spin.to_3x3() @ UP)

    # A leg turned on a lathe from `profile`, (radius, height) from the floor up, at x, z, in `color`.
    def turned(self, profile, x, z, color, sides=10):
        self.lathe([(r, y, lit(color, .92 + .1 * (k % 2))) for k, (r, y) in enumerate(profile)], (x, 0, z), sides=sides)

    # A turned part from `a` to `b`, as thick at each share t of the way as its `profile` (t, radius) says.
    def spindle(self, a, b, profile, color, sides=8):
        a, b = Vector(a), Vector(b)
        flat = Vector((1, 0, 0)) if abs((b - a).normalized().x) < .9 else UP
        self.tube([a.lerp(b, t) for t, _ in profile], [r for _, r in profile], color, sides=sides, flat=flat)

    # A terracotta pot standing at `at` `radius` across its rim, on its saucer, with soil `tall` * .9 up it.
    def clay_pot(self, at, radius, tall, color=CLAY):
        x, y, z = at
        self.lathe([(radius * .95, y, lit(color, .8)), (radius * 1.05, y + .012, color), (radius * 1.08, y + .022, lit(color, 1.08)),
                    (radius * .8, y + .02, lit(color, .7))], (x, 0, z), sides=20)
        rim, soil = lit(color, 1.08), rgb(0x4a3526)
        self.lathe([(radius * .66, y + .02, lit(color, .78)), (radius * .9, y + tall * .78, color), (radius * 1.04, y + tall * .8, rim),
                    (radius * 1.04, y + tall, lit(rim, 1.04)), (radius * .88, y + tall, lit(color, .8)), (radius * .86, y + tall * .9, soil),
                    (radius * .02, y + tall * .9, soil)], (x, 0, z), sides=20)

    # The authored pothos, grown on its sculptor to `stage` and scaled by `scale` into a pot whose soil is at `at`.
    def pothos(self, at, scale, stage, seed=83, turn=0.):
        plant = plants.Plant()
        species.pothos(plant, stage, "", seed=seed)
        place = Matrix.Translation(Vector(at)) @ spun(turn) @ Matrix.Scale(scale, 4)
        points = [place @ Vector((v.x, v.z, -v.y)) for v in plant.vertices]
        faces = [face if (points[face[1]] - points[face[0]]).cross(points[face[-1]] - points[face[0]]).y >= 0 else face[::-1]
                 for face in plant.faces]
        self.surface(points, faces, plant.pigments, smooth=True, weather=False)

    # A book standing at x on a shelf at `y`, its spine at z = `front`: `thick` across, `tall` and `deep`, with two
    # bands across its spine and its pages showing pale at its top. Leaned by `lean` about its foot.
    def book(self, x, y, front, thick, tall, deep, color, lean=0.):
        spin = spun(lean, "Z")
        at = Vector((x, y, front - deep / 2)) + spin.to_3x3() @ Vector((0, tall / 2, 0))
        self.box((thick, tall, deep), at, color, spin, bevel=.004, spread=.05, shade=(.9, 1.05))
        for k, band in enumerate((.78, .22)):
            self.box((thick * 1.02, .012, .004), at + spin.to_3x3() @ Vector((0, tall * (band - .5), deep / 2 + .001)),
                     lit(color, .7 if k else 1.35), spin, spread=0, skip=("-z",))
        self.box((thick * .84, .004, deep * .9), at + spin.to_3x3() @ Vector((0, tall / 2 + .001, -.004)), rgb(0xefe6d2), spin, spread=0,
                 skip=("-y",))

    # A run of books from x0 to x1 on a shelf at `y`, spines at z = `front`, at most `room` tall, now and then one
    # leaned or a short stack lying down. Returns where the run stopped.
    def books(self, x0, x1, y, front, room, deep=.2):
        pick = self.random
        x, k = x0, 0
        while x < x1 - .05:
            if k and pick.random() < .08 and x < x1 - .3:
                for s in range(pick.randint(2, 4)):
                    w = .24 - s * .02 + pick.uniform(-.01, .01)
                    self.box((w, .034, deep - .02), (x + .14 + pick.uniform(-.01, .01), y + .017 + s * .035, front - deep / 2),
                             pick.choice(BOOKS), spun(pick.uniform(-.06, .06)), bevel=.004, spread=.05)
                x += .3
                k += 1
                continue
            thick = pick.uniform(.03, .065)
            tall = room * pick.uniform(.68, .95)
            if pick.random() < .07 and x < x1 - .2:
                self.book(x + tall * .3 + thick / 2, y, front, thick, tall, deep - pick.uniform(0, .03), pick.choice(BOOKS), -.32)
                x += tall * .3 + thick + .01
            else:
                self.book(x + thick / 2, y, front, thick, tall, deep - pick.uniform(0, .03), pick.choice(BOOKS))
                x += thick + .003
            k += 1
        return x

    # A cloth hanging at z from y0 down to y1, spanning x0 to x1 = `across(t)` and gathered into `pleats` soft folds
    # `depth(t)` deep at each share t of the way down. Lighter on the crests, darker in the hollows; seen from both sides.
    def drape(self, across, y0, y1, z, pleats, depth, color, rows=18):
        cols = pleats * 4
        points, colors = [], []
        for r in range(rows + 1):
            t = r / rows
            a, b = across(t)
            for c in range(cols + 1):
                s = c / cols
                fold = sin(tau * pleats * s)
                points.append(Vector((a + (b - a) * s, y0 + (y1 - y0) * t, z + depth(t) * (fold + 1) / 2)))
                colors.append(lit(color, .8 + .24 * (fold + 1) / 2 - .06 * t))
        faces = [(r * (cols + 1) + c, r * (cols + 1) + c + 1, (r + 1) * (cols + 1) + c + 1, (r + 1) * (cols + 1) + c)
                 for r in range(rows) for c in range(cols)]
        front = [f if (points[f[1]] - points[f[0]]).cross(points[f[3]] - points[f[0]]).z > 0 else f[::-1] for f in faces]
        self.surface(points, front, colors, smooth=True)
        self.surface(points, [f[::-1] for f in front], [lit(c, .8) for c in colors], smooth=True)
