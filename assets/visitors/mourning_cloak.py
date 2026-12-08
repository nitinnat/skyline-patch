import sys
from math import cos, pi
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, spot

wine, cocoa, umber, lavender, butter, cream = map(rgb, ("472735", "6f4639", "2e222d", "809bda", "e8ca8a", "fff0c8"))

FORE = [
    (.064, -.166), (.285, -.373), (.579, -.518), (.898, -.567), (1.012, -.525),
    (.982, -.418), (.944, -.357), (.954, -.287), (.891, -.208), (.878, -.135),
    (.777, -.044), (.726, .032), (.55, .095), (.31, .127), (.078, .103),
]
HIND = [
    (.163, -.039), (.404, -.079), (.609, -.025), (.747, .079), (.774, .181),
    (.743, .27), (.751, .344), (.651, .401), (.624, .465), (.516, .492),
    (.458, .549), (.339, .552), (.225, .51), (.131, .415), (.064, .214),
]


def cloak(x, y, r, u):
    wash = blend(cocoa, wine, .5 + .5 * r)
    dark = blend(wash, umber, ramp(r, .68, .24))
    edge = .87 + .014 * cos(u * 31 * pi)
    trim = blend(butter, cream, ramp(r, .91, .13))
    return blend(dark, trim, ramp(r, edge, .048) * ramp(u, .25, .18) * (1 - ramp(u, .96, .12)))


FORE_SPOTS = [(.795, -.386), (.776, -.266), (.738, -.158), (.656, -.039), (.552, .043)]
HIND_SPOTS = [(.645, .173), (.627, .267), (.548, .349), (.439, .415), (.336, .444), (.229, .399)]

lepidopteran("Mourning cloak", FORE, HIND, cloak, cloak, ("66473c", "33232a", "231c24"), bulk=1.06,
             fore_marks=[spot(center, (.031, .020), lavender, 7) for center in FORE_SPOTS],
             hind_marks=[spot(center, (.029, .020), lavender, 7) for center in HIND_SPOTS])
