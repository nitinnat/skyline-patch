import os
import sys
from math import cos, pi, sin
from pathlib import Path

import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from kit import Plant, STAGES, UP, direction

ORIGIN = Vector((0, 0, 0))
GOLDEN = pi * (3 - 5 ** .5)
SEASONS = ("bare", "autumn", "blossom")
LEAFINESS = {"seedling": .3, "growing": .85, "blooming": 1, "dormant": .55}
SEASON_LEAFINESS = {"": 1, "autumn": .85, "blossom": .15, "bare": 0}


def gray(value):
    return (value,) * 3


def point_on(path, t):
    scaled = t * (len(path) - 1)
    k = min(int(scaled), len(path) - 2)
    return Vector(path[k]).lerp(Vector(path[k + 1]), scaled - k)


class Sculpt:
    def __init__(self, stage, look):
        tokens = look.split("-") if look else []
        self.stage = stage
        self.season = next((token for token in tokens if token in SEASONS), "")
        self.fruit = "fruit" in tokens
        self.bloom = self.season == "blossom" or stage == "blooming" and self.season not in {"autumn", "bare"}
        self.leafiness = LEAFINESS.get(stage, 1) * SEASON_LEAFINESS[self.season]
        self.parts = {}

    def channel(self, name):
        if name not in self.parts:
            self.parts[name] = Plant()
        return self.parts[name]

    def count(self, base):
        return round(base * self.leafiness)

    def stem(self, path, base, tip, sides=5, channel="stem"):
        radii = [base + (tip - base) * i / (len(path) - 1) for i in range(len(path))]
        self.channel(channel).tube(path, radii, (gray(.62), gray(.95)), sides)

    def branch(self, start, yaw, lean, length, base, tip, bend=.2):
        start = Vector(start)
        forward = direction(yaw, lean)
        path = [start + forward * (length * t) + UP * (length * bend * sin(pi * t)) for t in (0, .33, .66, 1)]
        self.stem(path, base, tip)
        return path

    def blade(self, start, angle, lift, length, width, *, curl=.18, rib=.15, profile="oval", tone=.9, channel="leaf"):
        forward = direction(angle, lift)
        side = direction(angle + pi / 2)
        normal = forward.cross(side)
        start = Vector(start)
        if profile == "strap":
            stations = ((.22, 1), (.52, .82), (.81, .43))
        elif profile == "heart":
            stations = ((-.08, .54), (.19, 1), (.49, .80), (.74, .42))
        elif profile == "lobed":
            stations = ((.14, .64), (.31, 1), (.44, .68), (.55, .90), (.74, .55), (.82, .57))
        else:
            stations = ((.23, .75), (.49, 1), (.76, .65))
        verts, colors = [start], [gray(.62 * tone)]
        faces = [(0, 1, 2), (0, 2, 3)]
        for j, (t, w) in enumerate(stations):
            spine = start + forward * (length * t) + normal * (length * curl * sin(pi * t * 1.13))
            ridge = normal * (width * rib * w)
            verts.extend((spine - side * (width * w) - ridge, spine, spine + side * (width * w) - ridge))
            colors.extend(gray(tone * value) for value in (.73 + .11 * t, 1 - .12 * t, .84 + .05 * t))
            if j:
                for i in range(2):
                    a = j * 3 + i - 2
                    faces.append((a, a + 3, a + 4, a + 1))
        tip = len(verts)
        verts.append(start + forward * length - normal * (length * curl * .38))
        colors.append(gray(tone * .9))
        faces.extend(((tip - 3, tip, tip - 2), (tip - 2, tip, tip - 1)))
        self.channel(channel).surface(verts, faces, colors)

    def leaves(self, path, count, length, width, *, start=.25, lift=.3, profile="oval"):
        for i in range(count):
            at = point_on(path, start + (1 - start) * (i + .5) / count)
            self.blade(at, i * GOLDEN, lift, length, width, profile=profile, tone=.8 + .08 * (i % 3))

    def bud(self, pos, direction, radius, length, channel, palette=(gray(.69), gray(1)), sides=6):
        pos, direction = Vector(pos), Vector(direction)
        self.channel(channel).tube(
            [pos - direction * (.52 * length), pos - direction * (.29 * length),
             pos + direction * (.16 * length), pos + direction * (.5 * length)],
            [radius * .22, radius, radius * .92, radius * .28], palette, sides,
        )

    def ball(self, center, radius, channel="fruit"):
        steps = 4
        path = [Vector(center) + UP * (radius * cos(pi * (i + .5) / steps)) for i in range(steps)]
        radii = [radius * sin(pi * (i + .5) / steps) for i in range(steps)]
        self.channel(channel).tube(path, radii, (gray(.72), gray(1)), 6)

    def blossom(self, center, radius, axis=UP, *, petals=5, cup=.3):
        center = Vector(center)
        axis = Vector(axis).normalized()
        across = axis.cross(Vector((0, 1, 0))).normalized()
        along = axis.cross(across)
        petal = self.channel("flower")
        for j in range(petals):
            a = j * 2 * pi / petals + .23
            out = across * cos(a) + along * sin(a)
            side = axis.cross(out)
            rim = center + radius * (out * .79 + axis * cup)
            curl = center + radius * (out + axis * (cup + .08))
            waist = center + radius * (out * .35 - axis * .06)
            petal.surface(
                [center, waist - side * (.19 * radius), rim - side * (.29 * radius),
                 curl, rim + side * (.29 * radius), waist + side * (.19 * radius), waist, rim],
                [(0, 6, 1), (0, 5, 6), (6, 7, 2, 1), (6, 5, 4, 7), (7, 3, 2), (7, 4, 3)],
                [gray(v) for v in (.50, .69, .86, .98, .88, .72, .81, 1)],
            )
        self.bud(center + axis * (radius * .10), axis, radius * .19, radius * .25,
                 "detail", ((.65, .36, .06), (1, .78, .31)), sides=5)

    def finish(self, path):
        for name, plant in self.parts.items():
            mesh = bpy.data.meshes.new(name)
            mesh.from_pydata(plant.vertices, [], plant.faces)
            mesh.update()
            colors = mesh.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
            for swatch, pigment in zip(colors.data, plant.pigments):
                swatch.color_srgb = (*pigment, 1)
            for face in mesh.polygons:
                face.use_smooth = True
            material = bpy.data.materials.new(name)
            material.use_nodes = True
            material.use_backface_culling = name in {"stem", "fruit", "detail"}
            nodes = material.node_tree.nodes
            surface = nodes.get("Principled BSDF")
            surface.inputs["Roughness"].default_value = .63 if name in {"leaf", "fruit"} else .83
            pigment = nodes.new("ShaderNodeVertexColor")
            pigment.layer_name = colors.name
            material.node_tree.links.new(pigment.outputs["Color"], surface.inputs["Base Color"])
            mesh.materials.append(material)
            bpy.context.collection.objects.link(bpy.data.objects.new(name, mesh))
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_all_vertex_colors=True)


def seedling(s):
    crown = Vector((0, 0, .9))
    s.stem([ORIGIN, Vector((.22, .05, .45)), crown], .03, .02, sides=4)
    for i, (length, lift) in enumerate(((.5, .4), (.44, .3), (.24, 1.4))):
        s.blade(crown, i * GOLDEN, lift, length, length * .34, tone=.87 + .06 * i)


def export_forms(build, *, fruit=False, seasons=()):
    variants = list(STAGES) + (["blooming-fruit"] if fruit else [])
    variants += [f"{stage}-{season}" for season in seasons for stage in STAGES[1:]]
    for variant in variants:
        stage, _, look = variant.partition("-")
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sculpt = Sculpt(stage, look)
        if stage == "seedling":
            seedling(sculpt)
        else:
            build(sculpt)
        sculpt.finish(Path(os.environ["PLANT_GLBS"]) / f"{variant}.glb")
