import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.families import umbel
from crops.shapes import CREAM, GOLDEN_ANGLE, NEEDLE, ORANGE, SCALE, UP, dried, palette, pinnate, run_crop, sprout

TOPS = palette("3f7a32", "9bcf5a")


def build(plant, stage, look):
    if stage == "seedling":
        return sprout(plant, TOPS, NEEDLE)
    if stage == "dormant":
        return dried(plant, 5, .06, .12, NEEDLE)
    size = SCALE[stage]
    plant.tube([(0, 0, .06), (0, 0, .03), (0, 0, -.02)], [.036, .024, .004], ORANGE, sides=6)
    for i in range(9):
        pinnate(plant, UP * .03, i * GOLDEN_ANGLE, .28 * size, 4, TOPS, NEEDLE, width=.045 * size, droop=-1.1)
    if stage == "blooming":
        umbel(plant, .45, size, CREAM, count=8)


run_crop(build)
