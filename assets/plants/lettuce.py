import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from crops.shapes import GOLD, ORIGIN, ROUND, SCALE, DRY, bloom, palette, rosette, run_crop, shoot, sprout

LEAF = palette("3f7a32", "b8dc6e")


def build(plant, stage, look):
    if stage == "seedling":
        return sprout(plant, LEAF, ROUND)
    size = SCALE[stage]
    if stage == "dormant":
        return rosette(plant, 6, .2, .09, DRY, ROUND, lift=.02, arch=.02, cup=.15)
    rosette(plant, 9, .26 * size, .12 * size, LEAF, ROUND, lift=.35, arch=.2)
    if stage == "blooming":
        tip = shoot(plant, ORIGIN, 1.1, .03, .75, .012)
        bloom(plant, tip, .05, GOLD, GOLD, count=5)


run_crop(build)
