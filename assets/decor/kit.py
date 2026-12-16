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


buildings = borrow("buildings_kit", "buildings/kit.py")
# The plants' sculptor imports its own kit by the name this one has, so it is lent that name while it loads.
here = sys.modules["kit"]
sys.modules["kit"] = plants = borrow("plants_kit", "plants/kit.py")
species = borrow("species", "plants/species.py")
sys.modules["kit"] = here

UP = buildings.UP
lit, mix, rgb = buildings.lit, buildings.mix, buildings.rgb
IRON = rgb(0x2f3236)
FLAME = (rgb(0xe0441a), rgb(0xff8a2a), rgb(0xffd36a))


def zup(p):
    return Vector((p[0], -p[2], p[1]))


# Weather on a small piece: damp and splash-back in the few inches above the ground, and a fine wash of lighter and
# darker patches so no face reads as one flat colour.
def worn(color, p):
    low = max(0, 1 - p.y / .16) ** 1.5
    wash = 1 + .07 * (sin(23 * p.x + 9 * p.y) * sin(17 * p.z - 13 * p.y) + .5 * sin(7 * p.x + 5 * p.z + 11 * p.y))
    return lit(mix(color, (.3, .33, .22), .22 * low), wash * (1 - .14 * low))


def turned(axis, angle):
    return Matrix.Rotation(angle, 4, axis)


# A garden piece in the game's frame: x to the right, y up, z towards the camera, the middle of its tile at the origin
# and the ground at y = 0. Its painted surfaces are the Body; `Lamp` is glass the game lights at dusk and `Sway` the
# leaves and flowers that move in the wind.
# The game casts a piece's shadow from its Body's outline, so the plain hull a building's roof leaves for that is dropped.
class Piece(buildings.Building):
    def surface(self, vertices, faces, colors, part="Body", smooth=False, weather=True):
        if part == "Shadow":
            return
        if weather and part != "Lamp":
            colors = [worn(color, Vector(p)) for color, p in zip(colors, vertices)]
        super().surface(vertices, faces, colors, part, smooth, weather=False)

    # A sawn board `size` across, centred at `at`: chamfered, a little off square and out of true, its own tone, and
    # darker at its foot than its top.
    def board(self, size, at, color, spin=Matrix(), bevel=None, skip=(), wobble=.025, spread=.08, shade=(.8, 1.06), part="Body"):
        pick = self.random
        crooked = turned("X", pick.uniform(-wobble, wobble)) @ turned("Z", pick.uniform(-wobble, wobble))
        size = [s * pick.uniform(.97, 1.03) for s in size]
        self.box(size, at, color, spin.to_4x4() @ crooked, bevel=min(size) / 4 if bevel is None else bevel, skip=skip, shade=shade,
                 spread=spread, part=part)

    # A board from `a` to `b`, `size` across and thick.
    def beam(self, a, b, size, color, **look):
        a, b = Vector(a), Vector(b)
        spin = (b - a).to_track_quat("Y", "Z").to_matrix().to_4x4()
        self.board((size[0], (b - a).length, size[1]), (a + b) / 2, color, spin, **look)

    # A flat shape: the polygon `outline` in its own x and y, `depth` thick along its z, chamfered by `bevel`.
    def slab(self, outline, depth, at, color, spin=Matrix(), bevel=0, shade=(.85, 1.05), spread=.06, part="Body"):
        if sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(outline, outline[1:] + outline[:1])) < 0:
            outline = outline[::-1]
        mesh = bmesh.new()
        back = [mesh.verts.new((x, y, -depth / 2)) for x, y in outline]
        front = [mesh.verts.new((x, y, depth / 2)) for x, y in outline]
        mesh.faces.new(front)
        mesh.faces.new(back[::-1])
        for k in range(len(outline)):
            mesh.faces.new((back[k - 1], back[k], front[k], front[k - 1]))
        if bevel:
            bmesh.ops.bevel(mesh, geom=list(mesh.edges), offset=bevel, segments=1, affect="EDGES", profile=.5, clamp_overlap=True)
        mesh.verts.index_update()
        place = Matrix.Translation(Vector(at)) @ spin.to_4x4()
        color = self.tone(color, spread)
        ys = [y for _, y in outline]
        low, high = min(ys), max(ys)
        self.surface(
            [place @ v.co for v in mesh.verts],
            [tuple(v.index for v in f.verts) for f in mesh.faces],
            [lit(color, shade[0] + (shade[1] - shade[0]) * (v.co.y - low) / (high - low)) for v in mesh.verts],
            part,
        )
        mesh.free()

    # A turned band about the upright through `at`: rings of (radius, height, colour) from the bottom up, open at both
    # ends unless `cap` closes the top.
    def band(self, rings, at, sides=12, cap=False, smooth=True, part="Body", phase=.5):
        at = Vector(at)
        vertices, colors, faces = [], [], []
        for k, (radius, height, color) in enumerate(rings):
            for i in range(sides):
                angle = tau * (i + phase) / sides
                vertices.append(at + Vector((radius * cos(angle), height, radius * sin(angle))))
                colors.append(lit(color, .88 + .16 * sin(angle + .6)))
                if k:
                    a, b = k * sides + i, k * sides + (i + 1) % sides
                    faces.append((a, b, b - sides, a - sides))
        if cap:
            faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
        self.surface(vertices, faces, colors, part, smooth=smooth)

    # A round nail or rivet head on a face at `at` whose outward normal is `out`.
    def nail(self, at, out, size=.012, color=IRON):
        out = Vector(out).normalized()
        side = out.cross(UP if abs(out.y) < .9 else Vector((1, 0, 0))).normalized() * size
        up = out.cross(side)
        at = Vector(at) + out * .002
        self.face([at - side - up, at + side - up, at + side + up, at - side + up], [lit(color, 1.2), color, lit(color, .8), color], weather=False)

    # A tongue of fire rising `height` from `base`, `width` across at its widest and its tip leant by `lean` in x and z,
    # orange at the root and yellow at the tip. Its part is the fire the game sets flickering.
    def flame(self, base, height, lean, width, part="Ember"):
        base = Vector(base)
        vertices, colors, faces = [], [], []
        for k in range(7):
            t = k / 6
            middle = base + Vector((lean[0] * t * t, height * t, lean[1] * t * t))
            r = width * sin(pi * min(1, .25 + t)) ** .8 * (1 - t) ** .6 + .002
            color = mix(FLAME[0], FLAME[1], min(1, t * 2.2)) if t < .45 else mix(FLAME[1], FLAME[2], (t - .45) / .55)
            for i in range(6):
                angle = tau * (i + .5 * (k % 2)) / 6
                vertices.append(middle + Vector((r * cos(angle), 0, r * sin(angle))))
                colors.append(color)
                if k:
                    a, b = k * 6 + i, k * 6 + (i + 1) % 6
                    faces.append((a, b, b - 6, a - 6))
        faces.append(tuple(reversed(range(36, 42))))
        self.surface(vertices, faces, colors, part, smooth=True, weather=False)

    # Sculpted with the plants' own leaf and flower makers, which draw with z up and both sides of a leaf. The swaying
    # layers draw only front faces, so each of its faces is drawn once from each side; on a body every face is turned to
    # face up, towards the camera.
    def sculpt(self, draw, part="Body"):
        plant = plants.Plant()
        draw(species.Sculptor(plant, self.random.randrange(1 << 30)))
        points = [Vector((v.x, v.z, -v.y)) for v in plant.vertices]
        if part.startswith("Sway"):
            for faces in (plant.faces, [face[::-1] for face in plant.faces]):
                self.surface(points, faces, plant.pigments, part, smooth=True, weather=False)
            return
        faces = [face if (points[face[1]] - points[face[0]]).cross(points[face[-1]] - points[face[0]]).y >= 0 else face[::-1]
                 for face in plant.faces]
        self.surface(points, faces, plant.pigments, part, smooth=True, weather=False)

    def leaf(self, base, forward, length, dark, light, part="Body", outline=species.PEPPER, **shape):
        self.sculpt(lambda s: s.leaf(zup(base), zup(forward), length, outline, species.leaf_paint(s, dark, light), **shape), part)

    def flower(self, centre, facing, radius, petal, heart, part="Body", **shape):
        self.sculpt(lambda s: s.flower(zup(centre), zup(facing), radius, petal, heart, **shape), part)
