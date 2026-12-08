import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, spot


cream, pearl, charcoal = map(rgb, ("d8d1ae", "fbf8e9", "4c4846"))

FORE = [
    (.065, -.162), (.215, -.32), (.477, -.442), (.733, -.472), (.906, -.368),
    (.955, -.225), (.893, -.105), (.762, .015), (.552, .102), (.293, .149), (.074, .101),
]
HIND = [
    (.155, -.031), (.343, -.045), (.566, .018), (.699, .148), (.69, .299),
    (.576, .441), (.4, .511), (.218, .484), (.107, .369), (.059, .205),
]


def fore(x, y, r, u):
    paper = blend(cream, pearl, ramp(r, .18, .31))
    apex = ramp(r, .76 + .56 * abs(u - .41), .08) * ramp(u, .20, .14) * (1 - ramp(u, .71, .17))
    return blend(paper, charcoal, apex)


def hind(x, y, r, u):
    return blend(cream, pearl, .48 + .4 * r)


lepidopteran("Cabbage white", FORE, HIND, fore, hind, ("abaaa1", "635e58", "302a2f"), bulk=.84,
             fore_marks=[spot((.565, -.183), (.047, .038), charcoal),
                         spot((.422, .007), (.038, .028), charcoal)],
             hind_marks=[spot((.552, .085), (.037, .026), charcoal)])
