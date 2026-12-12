import os
import random
from math import atan2, cos, pi, sin, tau

import bmesh
import bpy
from mathutils import Matrix, Vector

UP = Vector((0, 1, 0))
AXES = {
    "+x": Vector((1, 0, 0)), "-x": Vector((-1, 0, 0)),
    "+y": Vector((0, 1, 0)), "-y": Vector((0, -1, 0)),
    "+z": Vector((0, 0, 1)), "-z": Vector((0, 0, -1)),
}
# The parts the game draws with its own materials, or uses and never draws: glass that lights at dusk, lamp and lantern
# glass, the plate its sign is painted on, a glasshouse's clear glass, and the plain hull that casts the building's
# shadow. Everything else is the Body, or painted by the game in colours of its choosing.
DRIVEN = ("Window", "Lamp", "Lantern", "Sign", "Glass", "Shadow")


def rgb(color):
    return tuple(((color >> shift) & 255) / 255 for shift in (16, 8, 0))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def lit(color, k):
    return tuple(min(1, c * k) for c in color)


def cut(span, holes):
    spans = [span]
    for a, b in holes:
        spans = [piece for s, e in spans for piece in ((s, min(e, a)), (max(s, b), e)) if piece[1] - piece[0] > 1e-4]
    return spans


# Weather on paint: splash-back and damp darken and green whatever is near the ground, and a slow wash of lighter and
# darker patches keeps any large face from reading as one flat colour.
def aged(color, p):
    low = max(0, 1 - p.y / .5) ** 1.6
    wash = 1 + .055 * (sin(7.3 * p.x + 3.1 * p.y) * sin(5.7 * p.z - 4.3 * p.y) + .5 * sin(2.1 * p.x + 1.7 * p.z + 2.9 * p.y))
    return lit(mix(color, (.3, .34, .24), .2 * low), wash * (1 - .16 * low))


# A building in the game's own frame: x to the right, y up, z towards the camera, the middle of its footprint at the
# origin and the ground at y = 0.
class Building:
    def __init__(self, seed, warp=lambda p: p):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.random = random.Random(seed)
        self.warp = warp
        self.surfaces = {}
        self.anchors = {}
        self.layer = None

    def tone(self, color, spread=.07):
        return lit(color, 1 + self.random.uniform(-spread, spread))

    def surface(self, vertices, faces, colors, part="Body", smooth=False, weather=True):
        points = [Vector(v) for v in vertices]
        if weather and part == "Body":
            colors = [aged(color, p) for color, p in zip(colors, points)]
        if self.layer:
            part = f"{self.layer}_{part}"
        self.surfaces.setdefault(part, []).append(([self.warp(p) for p in points], faces, colors, smooth))

    def face(self, corners, colors, part="Body", weather=True):
        self.surface(corners, [tuple(range(len(corners)))], colors, part, weather=weather)

    # A block `size` across, centred at `at` and turned by `spin`, with its edges chamfered by `bevel` and the faces
    # named in `skip` (by the block's own axes) left out. `shade` darkens or lightens it from its bottom to its top.
    def box(self, size, at, color, spin=Matrix(), bevel=0, skip=(), shade=(1, 1), spread=.06, part="Body", weather=True):
        mesh = bmesh.new()
        bmesh.ops.create_cube(mesh, size=1)
        bmesh.ops.scale(mesh, vec=Vector(size), verts=mesh.verts)
        mesh.normal_update()
        bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if any(f.normal.dot(AXES[axis]) > .9 for axis in skip)], context="FACES")
        if bevel:
            edges = [edge for edge in mesh.edges if len(edge.link_faces) == 2]
            bmesh.ops.bevel(mesh, geom=edges, offset=bevel, segments=1, affect="EDGES", profile=.5, clamp_overlap=True)
        mesh.verts.index_update()
        place = Matrix.Translation(Vector(at)) @ spin.to_4x4()
        color = self.tone(color, spread)
        low, high = shade
        self.surface(
            [place @ v.co for v in mesh.verts],
            [tuple(v.index for v in f.verts) for f in mesh.faces],
            [lit(color, low + (high - low) * (v.co.y / size[1] + .5)) for v in mesh.verts],
            part,
            weather=weather,
        )
        mesh.free()

    # A round bar through `path`, as thick as `radii` at each point. The path never runs along `flat`.
    def tube(self, path, radii, color, sides=6, part="Body", spread=.05, flat=UP):
        points = [Vector(p) for p in path]
        color = self.tone(color, spread)
        vertices, colors, faces = [], [], []
        for k, (point, radius) in enumerate(zip(points, radii)):
            tangent = (points[min(k + 1, len(points) - 1)] - points[max(0, k - 1)]).normalized()
            across = tangent.cross(flat).normalized()
            normal = tangent.cross(across)
            for i in range(sides):
                angle = tau * i / sides
                vertices.append(point + radius * (cos(angle) * across + sin(angle) * normal))
                colors.append(lit(color, .86 + .2 * sin(angle)))
                if k:
                    a, b = k * sides + i, k * sides + (i + 1) % sides
                    faces.append((a - sides, b - sides, b, a))
        faces.extend((tuple(reversed(range(sides))), tuple(range(len(vertices) - sides, len(vertices)))))
        self.surface(vertices, faces, colors, part, smooth=True)

    # A turned shape about the upright through `at`: rings of (radius, height, colour) from the bottom up, closed on top.
    def lathe(self, rings, at, sides=8, part="Body", smooth=True, weather=True):
        at = Vector(at)
        vertices, colors, faces = [], [], []
        for k, (radius, height, color) in enumerate(rings):
            for i in range(sides):
                angle = tau * (i + .5) / sides
                vertices.append(at + Vector((radius * cos(angle), height, radius * sin(angle))))
                colors.append(lit(color, .9 + .14 * sin(angle + .6)))
                if k:
                    a, b = k * sides + i, k * sides + (i + 1) % sides
                    faces.append((a, b, b - sides, a - sides))
        faces.append(tuple(reversed(range(len(vertices) - sides, len(vertices)))))
        self.surface(vertices, faces, colors, part, smooth=smooth, weather=weather)

    # A lumpy rounded mass, lighter on top: clipped foliage, a full sack.
    def blob(self, centre, radii, color, sides=8, rings=4, lumps=.1, part="Body"):
        centre = Vector(centre)
        vertices, colors, faces = [centre - Vector((0, radii[1], 0))], [lit(color, .6)], []
        for k in range(1, rings + 1):
            angle = pi * k / (rings + 1)
            for i in range(sides):
                around = tau * (i + .5 * (k % 2)) / sides
                swell = 1 + self.random.uniform(-lumps, lumps)
                vertices.append(centre + Vector((radii[0] * sin(angle) * cos(around) * swell, -radii[1] * cos(angle) * swell, radii[2] * sin(angle) * sin(around) * swell)))
                colors.append(lit(color, .62 + .5 * k / rings + self.random.uniform(-.07, .07)))
        vertices.append(centre + Vector((0, radii[1], 0)))
        colors.append(lit(color, 1.15))
        last = len(vertices) - 1
        for i in range(sides):
            after = (i + 1) % sides
            faces.extend(((0, 1 + i, 1 + after), (last, last - sides + after, last - sides + i)))
            for start in range(1, last - sides, sides):
                faces.append((start + i, start + sides + i, start + sides + after, start + after))
        self.surface(vertices, faces, colors, part, smooth=True, weather=False)

    # Shingles in courses down one slope of a roof, from a ridge `length` long starting at `ridge` and running `along`,
    # to an eave `slope` away `down` it. Each is its own face with its lower corners clipped, a little off its
    # neighbours in width, length and lift, and dark where the course above overhangs it. A course shares one tone, so
    # the roof reads as rows from far off. With `butts`, each shingle's lifted foot is closed by an upright edge in the
    # course's shadow, which snow lying on the roof leaves bare, so the courses still show under it as unbroken lines.
    def shingles(self, ridge, along, down, length, slope, colors, width=.3, exposure=.26, lift=.03, moss=(.42, .47, .3), butts=False):
        ridge, along, down = Vector(ridge), Vector(along).normalized(), Vector(down).normalized()
        flipped = along.cross(down).y > 0
        out = along.cross(down) * (1 if flipped else -1)
        course = 0
        while slope - course * exposure > .05:
            foot = slope - course * exposure
            head = max(0, foot - exposure * 1.45)
            edge = -width * (.5 * (course % 2) + self.random.uniform(0, .15))
            row = self.tone(self.random.choice(colors), .06)
            while edge < length:
                wide = width * self.random.uniform(.88, 1.12)
                a, b = max(0, edge), min(length, edge + wide)
                edge += wide
                if b - a < .04:
                    continue
                color = self.tone(row, .035)
                if course < 2 and self.random.random() < .2:
                    color = mix(color, moss, self.random.uniform(.12, .28))
                reach = foot + self.random.uniform(-.01, .01)
                rise = [lift * self.random.uniform(.75, 1.25) for _ in range(2)]
                clip = min(.05, (b - a) / 4)
                corners = [
                    ridge + along * (a + clip) + down * reach + out * rise[0],
                    ridge + along * (b - clip) + down * reach + out * rise[1],
                    ridge + along * b + down * (reach - clip) + out * rise[1],
                    ridge + along * b + down * head + out * .004,
                    ridge + along * a + down * head + out * .004,
                    ridge + along * a + down * (reach - clip) + out * rise[0],
                ]
                shades = [lit(color, k) for k in (1.14, 1.14, 1.04, .48, .48, 1.04)]
                if flipped:
                    corners.reverse()
                    shades.reverse()
                self.face(corners, shades)
                if butts:
                    toes = [ridge + along * a + down * reach, ridge + along * b + down * reach]
                    lip = [toes[0] + out * rise[0], toes[1] + out * rise[1], toes[1] + out * rise[1] - UP * ((rise[1] - .004) / out.y),
                           toes[0] + out * rise[0] - UP * ((rise[0] - .004) / out.y)]
                    if (lip[1] - lip[0]).cross(lip[3] - lip[0]).dot(down) < 0:
                        lip.reverse()
                    shadow = mix(color, (.4, .38, .36), .45)
                    self.face(lip, [lit(shadow, .8)] * 2 + [lit(shadow, .6)] * 2)
            course += 1

    # A pitched roof from a ridge `length` long starting at `ridge` and running `along`, each slope reaching `run` out
    # to its eave: shingles `widths` wide on the two slopes, a ridge beam under ridge tiles, a `fascia` deep under each
    # eave, a barge board at each gable end in `rakes`, and the two plain slopes that cast its shadow.
    def roof(self, ridge, along, length, run, pitch, colors, trim, widths=(.3, .3), exposure=.26, rakes=(True, True), fascia=.11, lift=.03, butts=False):
        ridge, along = Vector(ridge), Vector(along).normalized()
        slope = run / cos(pitch)
        tiles = round(length / .32)
        caps = [self.tone(lit(colors[0], 1.12), .1) for _ in range(tiles)]
        self.box((length, .1, .07), ridge + along * length / 2 - UP * .03, lit(colors[0], .92),
                 Matrix.Rotation(atan2(-along.z, along.x), 4, "Y"), skip=("-y",), spread=0)
        for side, width in zip((1, -1), widths):
            flat = along.cross(UP) * side
            down = flat * cos(pitch) - UP * sin(pitch)
            out = flat * sin(pitch) + UP * cos(pitch)
            eave = ridge + down * slope
            self.shingles(ridge, along, down, length, slope + .03, colors, width, exposure, lift, butts=butts)
            self.box((length, fascia, .03), eave + along * length / 2 - UP * (fascia / 2 + .005) - flat * .015, trim,
                     Matrix.Rotation(atan2(flat.x, flat.z), 4, "Y"), bevel=.01, skip=("-z", "-y"), shade=(.8, 1))
            for end, away, shown in zip((ridge, ridge + along * length), (-along, along), rakes):
                if shown:
                    spin = Matrix((down, out, down.cross(out))).transposed()
                    self.box((slope + .02, .12, .04), end + down * slope / 2 - out * .05 + away * .012, trim, spin, bevel=.012, shade=(.85, 1))
            for k, color in enumerate(caps):
                a = ridge + along * (length * k / tiles)
                b = ridge + along * min(length, length * (k + 1.14) / tiles)
                corners = [a + UP * .1, b + UP * .075, b + down * .17 + out * .04, a + down * .17 + out * .065]
                shades = [lit(color, 1.1)] * 2 + [lit(color, .78)] * 2
                self.face(corners if side > 0 else corners[::-1], shades if side > 0 else shades[::-1])
            sunk = [ridge - UP * .08, ridge + along * length - UP * .08, eave + along * length - UP * .08, eave - UP * .08]
            self.face(sunk, [trim] * 4, "Shadow")
        for end in (ridge, ridge + along * length):
            foot = along.cross(UP) * run - UP * (run * sin(pitch) / cos(pitch))
            self.face([end - UP * .08, end + foot - UP * .08, end + Vector((-foot.x, foot.y, -foot.z)) - UP * .08], [trim] * 3, "Shadow")

    # A clay pot standing at `at`, full of soil.
    def pot(self, at, radius, color, soil=(.29, .2, .15)):
        tall = radius * 1.5
        rim = lit(color, 1.08)
        self.lathe([(radius * .66, 0, lit(color, .8)), (radius * .92, tall * .84, color), (radius * 1.04, tall * .85, rim),
                    (radius * 1.04, tall, rim), (radius * .84, tall, soil), (radius * .84, tall - .012, soil)], at)

    def anchor(self, name, at):
        self.anchors[name] = Vector(at)

    # Parts made while a `layer` is set are named `<layer>_<part>` and stand under a node named for the layer, which the
    # game shows or hides whole.
    def export(self):
        layers = {}
        for part, surfaces in self.surfaces.items():
            vertices, faces, colors, smooth = [], [], [], []
            for points, polygons, pigments, soft in surfaces:
                offset = len(vertices)
                vertices.extend((p.x, -p.z, p.y) for p in points)
                faces.extend(tuple(i + offset for i in polygon) for polygon in polygons)
                colors.extend(pigments)
                smooth.extend([soft] * len(polygons))
            data = bpy.data.meshes.new(part)
            data.from_pydata(vertices, [], faces)
            data.update()
            for face, soft in zip(data.polygons, smooth):
                face.use_smooth = soft
            material = bpy.data.materials.new(part)
            material.use_nodes = True
            if part.split("_")[-1] not in DRIVEN:
                layer = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
                for swatch, pigment in zip(layer.data, colors):
                    swatch.color_srgb = (*pigment, 1)
                nodes = material.node_tree.nodes
                color = nodes.new("ShaderNodeVertexColor")
                color.layer_name = layer.name
                material.node_tree.links.new(color.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])
            data.materials.append(material)
            mesh = bpy.data.objects.new(part, data)
            bpy.context.collection.objects.link(mesh)
            if "_" in part:
                name = part.split("_")[0]
                if name not in layers:
                    layers[name] = bpy.data.objects.new(name, None)
                    bpy.context.collection.objects.link(layers[name])
                mesh.parent = layers[name]
            print(f"[building] {part} tris={sum(len(face) - 2 for face in faces)}")
        for name, at in self.anchors.items():
            marker = bpy.data.objects.new(name, None)
            marker.location = (at.x, -at.z, at.y)
            bpy.context.collection.objects.link(marker)
        bpy.ops.export_scene.gltf(filepath=os.environ["BUILDING_GLB"], export_format="GLB", export_all_vertex_colors=True)


# One outside face of a building, seen from outside: `origin` is its bottom left corner and `right` runs along it.
# Everything on it is placed by how far along and up it is, and how far `out` from the wall it stands.
class Wall:
    def __init__(self, building, origin, right):
        self.building = building
        self.origin = Vector(origin)
        self.right = Vector(right).normalized()
        self.out = self.right.cross(UP)
        self.spin = Matrix.Rotation(atan2(self.out.x, self.out.z), 4, "Y")

    def at(self, x, y, out=0):
        return self.origin + self.right * x + UP * y + self.out * out

    # A block `size` along, up and out, its back `out` from the wall and its middle at x, y; `tilt` leans it in the wall.
    def box(self, size, x, y, out, color, tilt=0, skip=("-z",), **look):
        spin = self.spin @ Matrix.Rotation(tilt, 4, "Z")
        self.building.box(size, self.at(x, y, out + size[2] / 2), color, spin, skip=skip, **look)

    def panel(self, x0, y0, x1, y1, out, color, shade=(1, 1), part="Body"):
        corners = [self.at(x0, y0, out), self.at(x1, y0, out), self.at(x1, y1, out), self.at(x0, y1, out)]
        self.building.face(corners, [lit(color, shade[0])] * 2 + [lit(color, shade[1])] * 2, part)

    # Upright boards between the `edges`, from `low` up to the roof line `top(x)`, around the `holes` (x0, y0, x1, y1).
    # Each board has its own tone and stands a hair off its neighbours; `rows` are heights the shading turns at, and the
    # top of the wall darkens under the eave.
    def boards(self, edges, low, top, color, holes=(), rows=(), proud=.012, spread=.09, eave=.3):
        for a, b in zip(edges, edges[1:]):
            tone = self.building.tone(color, spread)
            out = self.building.random.uniform(0, proud)
            xs = sorted({a, b, *(x for hole in holes for x in (hole[0], hole[2]) if a < x < b)})
            for x0, x1 in zip(xs, xs[1:]):
                blocked = [(hole[1], hole[3]) for hole in holes if hole[0] < (x0 + x1) / 2 < hole[2]]
                for y0, y1 in cut((low, max(top(x0), top(x1))), blocked):
                    ys = [y0, *(y for y in rows if y0 < y < y1), y1]
                    for p, q in zip(ys, ys[1:]):
                        spots = [(x0, p), (x1, p), (x1, min(q, top(x1))), (x0, min(q, top(x0)))]
                        shades = [1 - .3 * min(1, max(0, (y - top(x) + eave) / eave)) for x, y in spots]
                        self.building.face([self.at(x, y, out) for x, y in spots], [lit(tone, k) for k in shades])

    # Battens over the joints at `xs`, stopping at the holes.
    def battens(self, xs, low, top, color, holes=(), size=(.05, .022), pad=.07):
        for x in xs:
            blocked = [(hole[1] - pad, hole[3] + pad) for hole in holes if hole[0] - pad < x < hole[2] + pad]
            for y0, y1 in cut((low, top(x)), blocked):
                self.box((size[0], y1 - y0, size[1]), x, (y0 + y1) / 2, .012, color, skip=("-z", "-y", "+y"), shade=(1, .78))

    # Lapped boards lying between the `edges`, each as wide as the wall is at its height (`span(y)`), around the holes.
    # A board's foot stands `lap` proud of the one below, and its head is in the shadow of the one above.
    def laps(self, edges, span, color, holes=(), lap=.028, spread=.07):
        for y0, y1 in zip(edges, edges[1:]):
            tone = self.building.tone(color, spread)
            (a, b), (ta, tb) = span(y0), span(y1)
            blocked = [(hole[0], hole[2]) for hole in holes if hole[1] < (y0 + y1) / 2 < hole[3]]
            for x0, x1 in cut((a, b), blocked):
                x3, x2 = (ta if x0 == a else x0), (tb if x1 == b else x1)
                corners = [self.at(x0, y0, lap), self.at(x1, y0, lap), self.at(x2, y1, .004), self.at(x3, y1, .004)]
                self.building.face(corners, [lit(tone, 1.05)] * 2 + [lit(tone, .7)] * 2)

    # A window in the hole x0, y0, x1, y1: glass set back in a reveal, a casing round it, glazing bars at the `bars`
    # (shares of its width, then of its height) and a sill.
    def window(self, x0, y0, x1, y1, frame, bars=((.5,), (.5,)), deep=.05, casing=.07, sill=.07, bevel=.012):
        w, h, cx, cy = x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2
        self.panel(x0, y0, x1, y1, -deep, frame, part="Window")
        self.reveal(x0, y0, x1, y1, deep, frame)
        for x in (x0 - casing / 2, x1 + casing / 2):
            self.box((casing, h, .035), x, cy, .012, frame, bevel=bevel, spread=.03)
        self.box((w + 2 * casing + .04, casing * 1.15, .05), cx, y1 + casing * .57, .012, frame, bevel=bevel, spread=.03)
        self.box((w + 2 * casing + .1, .05, sill + .05), cx, y0 - .025, 0, frame, bevel=bevel, spread=.03)
        for share in bars[0]:
            self.box((.032, h, .03), x0 + w * share, cy, -deep, frame, skip=("-z", "-y", "+y"), spread=.03)
        for share in bars[1]:
            self.box((w, .032, .03), cx, y0 + h * share, -deep, frame, skip=("-z", "-x", "+x"), spread=.03)

    # A course of rough stones under the wall, `length` long and about `tall`, leaving the `gap` (x0, x1) for a doorstep.
    def footing(self, length, tall, colors, gap=(0, 0)):
        pick = self.building.random
        x = -.07
        while x < length + .07:
            wide = min(pick.uniform(.24, .44), length + .07 - x)
            if x < gap[1] and x + wide > gap[0]:
                wide = gap[0] - x
                if wide < .1:
                    x = gap[1]
                    continue
            high = tall + pick.uniform(0, .04)
            self.box((wide - .014, high, .12 + pick.uniform(0, .03)), x + wide / 2, high / 2, -.03, pick.choice(colors),
                     bevel=.024, skip=("-z", "-y"), spread=.1, shade=(.82, 1.05))
            x += wide

    # A small lantern on a bracket: an iron cap and foot, and glass the game lights at dusk.
    def lantern(self, x, y, color, size=.085, stand=0):
        middle = self.at(x, y, stand + .15)
        self.box((.06, .2, .014), x, y + .04, stand + .012, color)
        self.box((.022, .022, .15), x, y + size + .05, stand + .012, color)
        self.building.box((size, size * 1.45, size), middle, color, self.spin, part="Lamp")
        self.building.box((size * 1.3, .014, size * 1.3), middle - UP * (size * .73 + .007), color, self.spin)
        self.building.lathe([(size * .95, 0, color), (size * .3, size * .62, color), (.01, size * .85, color)],
                            middle + UP * size * .725, sides=4, smooth=False)

    # The sides, head and foot of a hole `deep` into the wall, darker towards the back.
    def reveal(self, x0, y0, x1, y1, deep, color, foot=True):
        rim = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        for k, ((ax, ay), (bx, by)) in enumerate(zip(rim, rim[1:] + rim[:1])):
            if k == 0 and not foot:
                continue
            corners = [self.at(ax, ay, 0), self.at(bx, by, 0), self.at(bx, by, -deep), self.at(ax, ay, -deep)]
            self.building.face(corners, [lit(color, .85)] * 2 + [lit(color, .5)] * 2)
