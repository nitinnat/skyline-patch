import os
from math import cos, sin, tau
from pathlib import Path

import bpy
from mathutils import Vector

STAGES = ("seedling", "growing", "blooming", "dormant")
UP = Vector((0, 0, 1))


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

    def surface(self, vertices, faces, pigments):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(i + offset for i in face) for face in faces)
        self.pigments.extend(pigments)

    def tube(self, path, radii, palette, sides=6, flutes=0):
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
        self.surface(verts, faces, colors)

    def export(self, path):
        data = bpy.data.meshes.new("Sculpt")
        data.from_pydata(self.vertices, [], self.faces)
        data.update()
        colors = data.color_attributes.new(name="Pigment", type="BYTE_COLOR", domain="POINT")
        for swatch, pigment in zip(colors.data, self.pigments):
            swatch.color_srgb = (*pigment, 1)
        for face in data.polygons:
            face.use_smooth = True
        material = bpy.data.materials.new("Plant pigment")
        material.use_nodes = True
        material.use_backface_culling = False
        nodes = material.node_tree.nodes
        surface = nodes.get("Principled BSDF")
        surface.inputs["Roughness"].default_value = .8
        color = nodes.new("ShaderNodeVertexColor")
        color.layer_name = colors.name
        material.node_tree.links.new(color.outputs["Color"], surface.inputs["Base Color"])
        data.materials.append(material)
        bpy.context.collection.objects.link(bpy.data.objects.new("Sculpt", data))
        bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_all_vertex_colors=True)


def export_models(build, variants=STAGES):
    for variant in variants:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        plant = Plant()
        stage, _, look = variant.partition("-")
        build(plant, stage, look)
        plant.export(Path(os.environ["PLANT_GLBS"]) / f"{variant}.glb")
