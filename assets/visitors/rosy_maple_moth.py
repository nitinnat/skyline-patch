import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb

rose, raspberry, gold, cream = map(rgb, ("eb94b5", "c95185", "e6be57", "fff1a8"))

FORE = [
    (.081, -.151), (.231, -.279), (.462, -.376), (.721, -.417), (.911, -.356),
    (.955, -.251), (.895, -.117), (.776, .05), (.635, .177), (.475, .232), (.275, .226), (.075, .133),
]
HIND = [
    (.153, -.024), (.327, -.014), (.535, .089), (.683, .217), (.683, .36),
    (.591, .456), (.452, .504), (.279, .479), (.151, .36), (.067, .196),
]


def fore(x, y, r, u):
    stripe = abs(x + .55 * y - .437 + .045 * cos(y * 11))
    yellow = 1 - ramp(stripe, .16 + .06 * y, .057)
    colour = blend(raspberry, rose, .4 + r * .45)
    return blend(colour, blend(gold, cream, .4 + .55 * r), yellow)


def hind(x, y, r, u):
    flush = ramp(r, .88 - .055 * sin(u * pi), .14) * ramp(u, .31, .26)
    return blend(blend(gold, cream, r), rose, flush * .88)


lepidopteran("Rosy maple moth", FORE, HIND, fore, hind, ("ffdb7c", "c77a55", "894057"),
             bulk=1.5, roof=.43, comb=6)
