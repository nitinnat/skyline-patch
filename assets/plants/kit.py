import json
import os
from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

STAGES = ("seedling", "growing", "blooming", "dormant")
UP = Vector((0, 0, 1))
CATALOGUE = Path(__file__).resolve().parents[2] / "backend/app/catalogue/plants"
STAGE_SCALE = {"seedling": 1, "growing": .8, "blooming": 1, "dormant": .7}


def look(key):
    return next(p["look"] for f in sorted(CATALOGUE.glob("*.json")) for p in json.loads(f.read_text())
                if p["key"] == key)


# The procedural plant's height and spread in world units, so a model fills the pot as the plant it replaces.
def display_size(inches):
    return max(.25, 1.4 * (max(inches, 1) / 36) ** .62)


def stage_size(key, stage):
    if stage == "seedling":
        return .36, .3
    found = look(key)
    return tuple(display_size(found[k]) * STAGE_SCALE[stage] for k in ("height_in", "spread_in"))


def rgb(hex_color):
    return tuple(int(hex_color.lstrip("#")[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def direction(angle, lift=0):
    return Vector((cos(angle), sin(angle), lift)).normalized()


class Plant:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.pigments = []
        self.coats = []
        self.normals = {}

    # A part is what a species tint recolours (leaf, flower, fruit, calyx, or plant for none) and a finish is its sheen
    # in the game: matte, waxy, gloss or petal.
    def surface(self, vertices, faces, pigments, part="plant", finish="matte"):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(i + offset for i in face) for face in faces)
        self.pigments.extend(pigments)
        self.coats.extend([f"{part}-{finish}"] * len(faces))

    def tube(self, path, radii, palette, sides=6, flutes=0, part="plant", finish="matte"):
        points = [Vector(point) for point in path]
        verts, colors, faces = [], [], []
        for k, (point, radius) in enumerate(zip(points, radii)):
            tangent = (points[min(k + 1, len(points) - 1)] - points[max(0, k - 1)]).normalized()
            across = tangent.cross(UP if abs(tangent.z) < .95 else Vector((0, 1, 0))).normalized()
            normal = tangent.cross(across)
            for i in range(sides):
                angle = tau * i / sides
                width = radius * (1 + flutes * cos(angle * 5))
                verts.append(point + width * (cos(angle) * across + sin(angle) * normal))
                colors.append(mix(*palette, .38 + .22 * cos(angle + .9) + .18 * sin(k * 1.3 + i * 2)))
                if k:
                    a, b = k * sides + i, k * sides + (i + 1) % sides
                    faces.append((a - sides, b - sides, b, a))
        faces.extend((tuple(reversed(range(sides))), tuple(range(len(verts) - sides, len(verts)))))
        self.surface(verts, faces, colors, part, finish)

    def export(self, path):
        data = bpy.data.meshes.new("Sculpt")
        data.from_pydata(self.vertices, [], self.faces)
        data.update()
        if self.normals:
            data.normals_split_custom_set_from_vertices([self.normals.get(i, (0, 0, 0)) for i in range(len(self.vertices))])
        colors = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
        for swatch, pigment in zip(colors.data, self.pigments):
            swatch.color_srgb = (*pigment, 1)
        coats = sorted(set(self.coats))
        for face, coat in zip(data.polygons, self.coats):
            face.use_smooth = True
            face.material_index = coats.index(coat)
        for coat in coats:
            material = bpy.data.materials.new(coat)
            material.use_nodes = True
            material.use_backface_culling = False
            nodes = material.node_tree.nodes
            surface = nodes.get("Principled BSDF")
            surface.inputs["Roughness"].default_value = .8
            color = nodes.new("ShaderNodeVertexColor")
            color.layer_name = colors.name
            material.node_tree.links.new(color.outputs["Color"], surface.inputs["Base Color"])
            data.materials.append(material)
        print(f"[plant] {path} tris={sum(len(face) - 2 for face in self.faces)}")
        bpy.context.collection.objects.link(bpy.data.objects.new("Sculpt", data))
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_all_vertex_colors=True)


def export_models(build, variants=STAGES):
    for variant in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        plant = Plant()
        stage, _, look = variant.partition("-")
        build(plant, stage, look)
        plant.export(Path(os.environ["PLANT_GLBS"]) / f"{variant}.glb")
