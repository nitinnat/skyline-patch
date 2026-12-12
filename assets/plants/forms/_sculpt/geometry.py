import os
import random
import sys
import zlib
from math import cos, exp, pi, sin, tau
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from atlas import LEVEL, uv, write_png
from kit import STAGES, UP, direction, mix, rgb

ORIGIN = Vector((0, 0, 0))
GOLDEN = pi * (3 - 5 ** .5)
SEASONS = ("bare", "autumn", "blossom")
LEAFINESS = {"seedling": .3, "growing": .85, "blooming": 1, "dormant": .55}
SEASON_LEAFINESS = {"": 1, "autumn": .85, "blossom": .15, "bare": 0}
AUTUMN = tuple(map(rgb, ("c8661c", "dc8126", "a63a1c", "bc4c24", "cf9416", "e0ac26")))
CENTRE = rgb("e8b23a"), rgb("8a5a1c")
ATLAS = "/tmp/plant-atlas.png"
FINISH = {
    "leaf": (.68, True), "autumn": (.72, True), "flower": (.7, True),
    "detail": (.75, True), "stem": (.9, False), "fruit": (.42, False),
}
FOLIAGE = {"leaf", "autumn", "flower"}
VIEW = Vector((0, 0, 1))
# Colours are stored at half their linear value and the loader doubles them, so a painted value of 1 shows the
# species colour as it is and lighter leaf tips and highlights have room above it.
GAIN = 2
# What the loader tints. Each one's shading is scaled to average MEAN in linear light, a little over 1 because the
# atlas takes some back, and its highlights are eased under PEAK from KNEE up, so none reaches the stored ceiling.
TINTED = {"leaf", "flower", "fruit", "stem"}
MEAN, KNEE, PEAK = 1.08, 1.2, 1.7


def linear(value):
    return value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4


def eased(value):
    return value if value <= KNEE else KNEE + (PEAK - KNEE) * (1 - exp((KNEE - value) / (PEAK - KNEE)))


# The painted colours in linear light, each tinted material settled on its mean with its highlights under the peak.
def settled(pigments, tinted):
    colours = [tuple(map(linear, pigment)) for pigment in pigments]
    for _ in range(4 if tinted else 1):
        level = sum(map(max, colours)) / len(colours) if tinted else MEAN
        colours = [tuple(c * eased(max(colour) * MEAN / level) / max(max(colour), 1e-6) for c in colour)
                   for colour in colours]
    return colours


# A painted cell of the atlas averages LEVEL, which its vertices make up for.
def unpainted(cell):
    return 1 if cell == "solid" else 1 / LEVEL


def gray(value):
    return (value,) * 3


def point_on(path, t):
    scaled = min(max(t, 0), 1) * (len(path) - 1)
    k = min(int(scaled), len(path) - 2)
    return Vector(path[k]).lerp(Vector(path[k + 1]), scaled - k)


def tangent_on(path, t):
    scaled = min(max(t, 0), 1) * (len(path) - 1)
    k = min(int(scaled), len(path) - 2)
    return (Vector(path[k + 1]) - Vector(path[k])).normalized()


def rotate(v, axis, angle):
    return Quaternion(axis, angle) @ v


def across(axis):
    side = axis.cross(UP if abs(axis.z) < .95 else Vector((1, 0, 0))).normalized()
    return side, side.cross(axis).normalized()


def smooth(x):
    x = min(max(x, 0), 1)
    return x * x * (3 - 2 * x)


class Part:
    def __init__(self):
        self.vertices, self.faces, self.uvs, self.pigments, self.normals = [], [], [], [], []

    def add(self, vertices, faces, uvs, pigments, normals):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(i + offset for i in face) for face in faces)
        self.uvs.extend(uvs)
        self.pigments.extend(pigments)
        self.normals.extend(normals)


class Sculpt:
    def __init__(self, stage, look, seed):
        tokens = look.split("-") if look else []
        self.stage = stage
        self.season = next((token for token in tokens if token in SEASONS), "")
        self.fruit = "fruit" in tokens
        self.bloom = self.season == "blossom" or stage == "blooming" and self.season not in {"autumn", "bare"}
        self.leafiness = LEAFINESS[stage] * SEASON_LEAFINESS[self.season]
        self.rng = random.Random(zlib.crc32(seed.encode()))
        self.parts = {}
        self.crown = Vector((0, 0, .5)), Vector((.5, .5, .5))
        self.shade = .55

    @property
    def foliage(self):
        return "autumn" if self.season == "autumn" else "leaf"

    def channel(self, name):
        return self.parts.setdefault(name, Part())

    def keep(self, fraction=None):
        return self.rng.random() < (self.leafiness if fraction is None else fraction)

    def jitter(self, amount):
        return self.rng.uniform(-amount, amount)

    def outward(self, p):
        centre, radii = self.crown
        offset = p - centre
        return Vector((offset.x / radii.x, offset.y / radii.y, offset.z / radii.z))

    def leaf_tone(self):
        if self.season == "autumn":
            return self.rng.choice(AUTUMN)
        return gray(self.rng.uniform(.93, 1.09))

    def card(self, base, forward, normal, length, width, cell, *, segs=(3, 2), fold=.2, curl=.3, twist=0,
             tone=gray(1), channel=None, bend=.55, light=None, droop=0, cup=0):
        channel = channel or self.foliage
        d = Vector(forward).normalized()
        n = (Vector(normal) - d * Vector(normal).dot(d)).normalized()
        s = d.cross(n)
        nl, nw = segs
        rows, frames = [], []
        p = Vector(base)
        for i in range(nl + 1):
            rows.append(p.copy())
            frames.append((d.copy(), n.copy(), s.copy()))
            step = length / nl
            p = p + d * step
            angle = curl / nl
            d, n = rotate(d, s, -angle), rotate(n, s, -angle)
            d = (d - UP * (droop / nl)).normalized()
            n = (n - d * n.dot(d)).normalized()
            s = d.cross(n)
            s, n = rotate(s, d, twist / nl), rotate(n, d, twist / nl)
        verts, uvs, colors, normals = [], [], [], []
        for i, (centre, (_, ni, si)) in enumerate(zip(rows, frames)):
            t = i / nl
            for j in range(nw + 1):
                u = -1 + 2 * j / nw
                verts.append(centre + si * (u * width / 2) + ni * ((fold * abs(u) + cup * u * u) * width / 2))
                uvs.append(uv(cell, (u + 1) / 2, t))
                colors.append(tuple(c * (.92 + .2 * t) * unpainted(cell) for c in tone))
                normals.append(ni)
        faces = [(i * (nw + 1) + j, i * (nw + 1) + j + 1, (i + 1) * (nw + 1) + j + 1, (i + 1) * (nw + 1) + j)
                 for i in range(nl) for j in range(nw)]
        middle = rows[len(rows) // 2]
        out = (Vector(light) if light is not None else self.outward(middle)).normalized()
        face = sum((fr[1] for fr in frames), Vector()).normalized()
        if face.dot(out * .5 + VIEW) < 0:
            faces = [tuple(reversed(f)) for f in faces]
            normals = [-v for v in normals]
        for k, v in enumerate(verts):
            radial = Vector(light) if light is not None else self.outward(v)
            normals[k] = (normals[k] * (1 - bend) + radial.normalized() * bend).normalized()
        self.channel(channel).add(verts, faces, uvs, colors, normals)

    def tube(self, path, radii, *, sides=6, channel="stem", cell="solid", palette=(.7, 1), cap=True, wobble=0,
             color=(1, 1, 1)):
        path = [Vector(p) for p in path]
        verts, uvs, colors, normals, faces = [], [], [], [], []
        for k, (point, radius) in enumerate(zip(path, radii)):
            tangent = (path[min(k + 1, len(path) - 1)] - path[max(0, k - 1)]).normalized()
            side, up = across(tangent)
            for i in range(sides + 1):
                a = tau * i / sides
                ring = side * cos(a) + up * sin(a)
                r = radius * (1 + wobble * sin(a * 3 + k * 1.7))
                verts.append(point + ring * r)
                uvs.append(uv(cell, i / sides, k / (len(path) - 1)))
                light = .5 + .5 * ring.dot(Vector((.4, -.5, .75)).normalized())
                value = palette[0] + (palette[1] - palette[0]) * (.55 * light + .45 * k / (len(path) - 1))
                colors.append(tuple(c * value * unpainted(cell) for c in color))
                normals.append(ring)
                if k and i < sides:
                    a0, b0 = (k - 1) * (sides + 1) + i, (k - 1) * (sides + 1) + i + 1
                    faces.append((a0, a0 + sides + 1, b0 + sides + 1, b0))
        if cap:
            tip = len(verts)
            end = path[-1] + (path[-1] - path[-2]).normalized() * radii[-1] * .6
            verts.append(end)
            uvs.append(uv(cell, .5, 1))
            colors.append(tuple(c * palette[1] * unpainted(cell) for c in color))
            normals.append((path[-1] - path[-2]).normalized())
            last = (len(path) - 1) * (sides + 1)
            faces.extend((last + i + 1, last + i, tip) for i in range(sides))
        self.channel(channel).add(verts, faces, uvs, colors, normals)

    def lathe(self, base, axis, profile, *, sides=8, channel="fruit", cell="solid", tone=lambda t, a: gray(1),
              radius=lambda t, a: 1):
        axis = Vector(axis).normalized()
        side, up = across(axis)
        verts, uvs, colors, normals, faces = [], [], [], [], []
        rings = len(profile)
        for k, (height, width) in enumerate(profile):
            t = k / (rings - 1)
            for i in range(sides + 1):
                a = tau * i / sides
                ring = side * cos(a) + up * sin(a)
                r = width * radius(t, a)
                verts.append(Vector(base) + axis * height + ring * r)
                uvs.append(uv(cell, i / sides, t))
                colors.append(tuple(c * unpainted(cell) for c in tone(t, a)))
                prev = profile[max(k - 1, 0)]
                nxt = profile[min(k + 1, rings - 1)]
                slope = (nxt[1] - prev[1]) / max(nxt[0] - prev[0], 1e-4)
                normals.append((ring - axis * slope).normalized())
                if k and i < sides:
                    a0 = (k - 1) * (sides + 1) + i
                    faces.append((a0, a0 + sides + 1, a0 + sides + 2, a0 + 1))
        row = sides + 1
        for k in range(rings):
            for i in range(row):
                around = verts[k * row + (i + 1) % sides] - verts[k * row + (i - 1) % sides]
                along = verts[min(k + 1, rings - 1) * row + i] - verts[max(k - 1, 0) * row + i]
                normal = along.cross(around)
                if normal.length > 1e-7 and around.length > 1e-5:
                    normal.normalize()
                    normals[k * row + i] = normal if normal.dot(normals[k * row + i]) > 0 else -normal
        self.channel(channel).add(verts, faces, uvs, colors, normals)

    def fleshy(self, base, heading, normal, length, width, thick, *, tone=gray(1), sides=6, rings=5, tip=.85,
               rise=.15, channel=None):
        channel = channel or self.foliage
        d = Vector(heading).normalized()
        n = (Vector(normal) - d * Vector(normal).dot(d)).normalized()
        s = d.cross(n)
        verts, uvs, colors, normals, faces = [], [], [], [], []
        for k in range(rings):
            t = k / (rings - 1) * tip
            spine = Vector(base) + d * (length * t) + n * (length * rise * t * t)
            w = width * sin(pi * min(1, (t + .12) / 1.06)) ** .7
            top, bottom = thick * w / width * .55, thick * w / width
            for i in range(sides + 1):
                a = tau * i / sides
                lift = top if sin(a) > 0 else bottom
                verts.append(spine + s * (cos(a) * w) + n * (sin(a) * lift))
                uvs.append(uv("solid", i / sides, t))
                colors.append(tuple(c * (1.1 - .3 * t ** 2.5) * (.88 + .16 * sin(a) ** 2 * (sin(a) > 0)) for c in tone))
                normals.append((s * (cos(a) / max(w, 1e-4)) + n * (sin(a) / max(lift, 1e-4))).normalized())
                if k and i < sides:
                    a0 = (k - 1) * (sides + 1) + i
                    faces.append((a0, a0 + sides + 1, a0 + sides + 2, a0 + 1))
        end = len(verts)
        verts.append(Vector(base) + d * length + n * (length * rise))
        uvs.append(uv("solid", .5, 1))
        colors.append(tuple(c * .8 for c in tone))
        normals.append(d)
        last = (rings - 1) * (sides + 1)
        faces.extend((last + i + 1, last + i, end) for i in range(sides))
        self.channel(channel).add(verts, faces, uvs, colors, normals)

    def leaves_along(self, path, count, length, ratio, cell, *, start=.2, end=1, lift=.5, opposite=False,
                     shrink=.45, segs=(3, 2), fold=.3, curl=.45, cup=0, spin=0, droop=0, light=None):
        for i in range(count):
            t = start + (end - start) * i / max(count - 1, 1)
            at, tangent = point_on(path, t), tangent_on(path, t)
            side, up = across(tangent)
            for a in ((i * pi / 2 + spin, i * pi / 2 + spin + pi) if opposite else (i * GOLDEN * 1.0 + spin,)):
                out = side * cos(a) + up * sin(a)
                forward = (out + tangent * lift).normalized()
                size = length * (1 - shrink * t) * self.rng.uniform(.85, 1.1)
                keep, tone = self.keep(), self.leaf_tone()
                if keep:
                    self.card(at, forward, UP + tangent * .4 - out * .2, size, size * ratio, cell, segs=segs,
                              fold=fold, curl=curl, cup=cup, tone=tone, twist=self.jitter(.4), droop=droop,
                              light=light)

    def ball(self, centre, radius, *, axis=UP, squash=1, channel="fruit", sides=9, rings=6, dimple=.12,
             tone=(.66, 1)):
        profile = []
        for k in range(rings + 1):
            a = pi * k / rings
            h = -cos(a) * radius * squash
            w = sin(a) * radius
            if k == rings:
                h -= dimple * radius
            profile.append((h, max(w, 1e-4)))
        light = Vector((.35, -.45, .82)).normalized()
        axis = Vector(axis).normalized()
        side, up = across(axis)

        def shade(t, a):
            p = (side * cos(a) + up * sin(a)) * sin(pi * t) - axis * cos(pi * t)
            lit = max(0, p.dot(light))
            return gray(1.12 * (tone[0] + (tone[1] - tone[0]) * (.35 * t + .65 * lit ** 1.4)))

        self.lathe(centre, axis, profile, sides=sides, channel=channel, tone=shade)

    def flower(self, centre, axis, radius, *, petals=5, cell="petal", cup=.45, curl=-.4, width=.8, heart=.16,
               segs=(2, 2), spin=0, channel="flower"):
        centre, axis = Vector(centre), Vector(axis).normalized()
        side, up = across(axis)
        for j in range(petals):
            a = spin + j * tau / petals
            out = side * cos(a) + up * sin(a)
            forward = out * cos(cup) + axis * sin(cup)
            self.card(centre + out * (radius * .08), forward, axis, radius, radius * width, cell, segs=segs,
                      fold=.15, curl=curl, tone=gray(.9 + .1 * (j % 2)), channel=channel, bend=.35,
                      light=axis + out * .4)
        if heart:
            self.dome(centre + axis * (radius * .05), axis, radius * heart, CENTRE, sides=5)

    def dome(self, centre, axis, radius, palette, sides=6):
        profile = [(0, radius), (radius * .5, radius * .7), (radius * .7, 1e-4)]
        self.lathe(centre, axis, profile, sides=sides, channel="detail",
                   tone=lambda t, a: mix(palette[1], palette[0], .4 + .6 * t))

    def bud(self, base, axis, length, radius, *, channel="flower", sides=6, tone=(.72, 1)):
        profile = [(0, radius * .35), (length * .35, radius), (length, 1e-4)]
        self.lathe(base, axis, profile, sides=sides, channel=channel,
                   tone=lambda t, a: gray(tone[0] + (tone[1] - tone[0]) * t))

    def finish(self, path):
        image = bpy.data.images.load(ATLAS)
        image.alpha_mode = "STRAIGHT"
        for name, part in self.parts.items():
            if not part.faces:
                continue
            if name in FOLIAGE:
                centre, _ = self.crown
                for k, p in enumerate(part.vertices):
                    depth = smooth(self.outward(p).length ** 1.2)
                    lift = smooth((p.z - centre.z * .2) / max(centre.z * 1.8, .2))
                    floor = min(self.shade + .2, .95)
                    value = floor + (1.14 - floor) * (.7 * depth + .3 * lift)
                    part.pigments[k] = tuple(c * value for c in part.pigments[k])
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(part.vertices, [], part.faces)
            mesh.update()
            layer = mesh.uv_layers.new(name="UVMap")
            for loop in mesh.loops:
                layer.data[loop.index].uv = part.uvs[loop.vertex_index]
            colors = mesh.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
            for swatch, colour in zip(colors.data, settled(part.pigments, name in TINTED)):
                swatch.color = (*[c / GAIN for c in colour], 1)
            for face in mesh.polygons:
                face.use_smooth = True
            mesh.normals_split_custom_set_from_vertices([n.normalized() for n in part.normals])
            mesh.materials.append(material(name, image))
            bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_vertex_color="MATERIAL",
                                  export_all_vertex_colors=True)


def material(name, image):
    roughness, double = FINISH[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    surface = nodes.get("Principled BSDF")
    surface.inputs["Roughness"].default_value = roughness
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = image
    pigment = nodes.new("ShaderNodeVertexColor")
    pigment.layer_name = "Pigment"
    multiply = nodes.new("ShaderNodeMix")
    multiply.data_type = "RGBA"
    multiply.blend_type = "MULTIPLY"
    multiply.inputs["Factor"].default_value = 1
    links.new(texture.outputs["Color"], multiply.inputs[6])
    links.new(pigment.outputs["Color"], multiply.inputs[7])
    links.new(multiply.outputs[2], surface.inputs["Base Color"])
    if double:
        clip = nodes.new("ShaderNodeMath")
        clip.operation = "ROUND"
        links.new(texture.outputs["Alpha"], clip.inputs[0])
        links.new(clip.outputs[0], surface.inputs["Alpha"])
    return mat


def dicot_seedling(s):
    s.crown = Vector((0, 0, .45)), Vector((.5, .5, .5))
    stem = [ORIGIN, Vector((.01, 0, .18)), Vector((-.01, .01, .36))]
    s.tube(stem, [.035, .03, .024], sides=6, channel="leaf", palette=(.6, .85), cap=False)
    top = Vector(stem[-1])
    for k in range(2):
        a = k * pi + .4
        s.card(top - UP * .02, direction(a, .3), UP, .4, .26, "round", segs=(2, 2), fold=.3, curl=.35,
               tone=gray(.95))
    for k in range(4):
        a = k * pi / 2 + 1.2
        s.card(top + UP * .02, direction(a, 1.1 - .25 * (k % 2)), UP + direction(a) * .2, .55 - .08 * (k % 2), .36,
               "serrate", segs=(3, 2), fold=.35, curl=.45, tone=gray(.86 + .05 * k))
    s.card(top + UP * .03, direction(.3, 4), UP, .26, .16, "serrate", segs=(2, 2), fold=.5, curl=.2,
           tone=gray(1))


def export_forms(build, seed, *, fruit=False, seasons=(), seedling=dicot_seedling):
    variants = list(STAGES) + (["blooming-fruit"] if fruit else [])
    variants += [f"{stage}-{season}" for season in seasons for stage in STAGES[1:]]
    write_png(ATLAS)
    for variant in variants:
        stage, _, look = variant.partition("-")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sculpt = Sculpt(stage, look, seed)
        (seedling if stage == "seedling" else build)(sculpt)
        sculpt.finish(Path(os.environ["PLANT_GLBS"]) / f"{variant}.glb")
