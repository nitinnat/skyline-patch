import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from random import Random

from crops.families import (MILDEW, SQUASH_LEAF, SQUASH_STEM, WILT, gourd, squash_flower, squash_leaf,
                            squash_seedling, zucchini_skin)
from crops.shapes import GOLDEN, ORIGIN, UP, grow, heading, palette, sweep

FRUIT = palette("16351a", "6a9a4a")


def build(crop, stage, fruiting):
    if stage == "seedling":
        return squash_seedling(crop)
    rng = Random(4)
    dormant = stage == "dormant"
    size = .8 if stage == "growing" else 1
    crown = UP * .06
    sweep(crop, [ORIGIN, UP * .04, crown], [.05, .055, .04], SQUASH_STEM, sides=7)
    count = 8 if dormant else (11 if stage == "blooming" else 9)
    for i in range(count):
        t = i / (count - 1)
        angle = i * GOLDEN + rng.uniform(-.2, .2)
        squash_leaf(crop, crown, angle, (.42 - .14 * t) * size * (.85 if dormant else 1),
                    (MILDEW if i % 2 else WILT) if dormant else SQUASH_LEAF,
                    rise=(.25 if dormant else 1.15 - .55 * t), pitch=.35 - .3 * t, reach=.85 - .3 * t,
                    droop=.5 if dormant else 0, seed=i)
    if stage == "blooming" or (fruiting and stage == "growing"):
        for k in range(2):
            squash_flower(crop, crown + heading(k * 3, 0) * .05 + UP * .04, heading(k * 3, 1.1), .17)
    if fruiting or dormant:
        ripe = stage == "blooming" or dormant
        for k in range(1 if dormant else 3):
            angle = k * 2.1 + .6
            length = (.62 if dormant else .42 if ripe else .22) * size
            start = crown + heading(angle, 0) * .05 - UP * .02
            gourd(crop, start, heading(angle, -.12), length, length * (.2 if dormant else .17), FRUIT,
                  bend=.05, paint=zucchini_skin(FRUIT))


grow(build, fruiting=True)
