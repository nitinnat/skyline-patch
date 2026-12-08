import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from math import cos, sin

from crops.shapes import GOLD, LOBED, PETAL, SCALE, UP, bloom, blade, dried, palette, pod, run_crop, sprout, stem, tendril
from mathutils import Vector

LEAF = palette("3f7a32", "8fbf4b")
FRUIT = palette("2f6b2a", "9ccc6a")


def build(plant, stage, look):
    if stage == "seedling":
        return sprout(plant, LEAF, LOBED)
    if stage == "dormant":
        return dried(plant, 4, .08, .15, LOBED)
    size = SCALE[stage]
    path = [Vector((.04 * size * cos(i * .8), .04 * size * sin(i * .8), .1 * size * i)) for i in range(9)]
    stem(plant, path, .008 * size + .002)
    for i, node in enumerate(path[2::2]):
        angle = i * 2.1
        blade(plant, node, angle, .13 * size, .1 * size, LEAF, LOBED, .25, .1, .15, .5)
        tendril(plant, node, angle + 1.2, .03 * size)
    if stage == "blooming":
        for node in path[3::3]:
            bloom(plant, node, .03 * size, GOLD, GOLD, count=5, rise=.1, profile=PETAL, width=.32)
    if look == "fruit":
        for node in path[4::3]:
            pod(plant, node - UP * .01, node - UP * .16 + Vector((.02, 0, 0)), .02, FRUIT, (.7, 1, .95, .8, .6), sides=7)


run_crop(build, ("blooming-fruit", "growing-fruit"))
