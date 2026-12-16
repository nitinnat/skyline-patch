import sys
from math import cos, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, shade, spot

# An Isabella tiger moth, the woolly bear's moth: tawny forewings with a few faint dark dots in rows, paler salmon
# hindwings with small grey spots, and an orange body dotted black down its back.
tawny, ochre, buff, salmon, pepper, orange = map(rgb, ("c9924a", "b37a3a", "e2bb7c", "e4a88a", "4a3a30", "d9874a"))

FORE = [
    (.08, -.15), (.23, -.25), (.45, -.32), (.68, -.35), (.86, -.31), (.92, -.22),
    (.87, -.08), (.76, .06), (.6, .16), (.42, .2), (.24, .18), (.07, .11),
]
HIND = [
    (.15, -.01), (.32, 0), (.5, .08), (.62, .2), (.62, .33), (.53, .42),
    (.38, .45), (.23, .4), (.12, .29), (.06, .16),
]


def fore(x, y, r, u):
    return blend(blend(ochre, tawny, .35 + .5 * r), buff, .12 + .08 * sin(21 * x + 13 * y))


def hind(x, y, r, u):
    return blend(blend(buff, salmon, .3 + .6 * r), tawny, .2 * ramp(r, .9, .1))


def abdomen(p):
    colour = blend(blend(ochre, orange, .5 + 2.2 * p.z), tawny, .1 * cos(134 * p.y))
    dot = (1 - ramp(abs(((p.y + .05) / .1) % 1 - .5), .16, .06)) * (1 - ramp(abs(p.x), .016, .01)) * ramp(p.z, .02, .02)
    return shade(blend(colour, pepper, .85 * dot), p, .04)


DOTS = [(.35, -.24), (.55, -.26), (.73, -.25), (.42, -.06), (.62, -.07), (.78, -.04), (.5, .1)]
lepidopteran("Isabella tiger moth", FORE, HIND, fore, hind, ("cf9a56", "8f6136", "33281f"), bulk=1.3, roof=.55,
             fore_marks=[spot(dot, (.017, .014), pepper, 8) for dot in DOTS],
             hind_marks=[spot(dot, (.022, .018), pepper, 8) for dot in ((.44, .26), (.52, .17))],
             abdomen=abdomen)
