import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, spot

# A polyphemus moth: warm tan wings dusted darker at the root, a pale line edged in rose near each margin, a small
# clear window on each forewing and on each hindwing the great eye it is named for, yellow, black and blue round a
# clear centre.
tan, sand, umber, rose, cream, ink, blue, yellow, window = map(rgb, (
    "b98b55", "d4ad78", "7a5433", "c9877d", "efe0c2", "211b1a", "6f86a6", "e3c45a", "e8dccb"))

FORE = [
    (.08, -.16), (.27, -.31), (.52, -.43), (.78, -.5), (.98, -.52), (.99, -.42),
    (.93, -.25), (.84, -.06), (.7, .12), (.51, .22), (.29, .22), (.08, .13),
]
HIND = [
    (.15, -.03), (.36, -.03), (.58, .07), (.76, .22), (.81, .4), (.73, .56),
    (.56, .66), (.37, .65), (.21, .53), (.09, .3),
]


def ground(x, y, r):
    return blend(blend(umber, tan, ramp(r, .22, .2)), sand, .25 + .1 * sin(14 * x + 9 * y))


def margin(colour, r, u):
    bend = r + .02 * sin(u * 7 * pi)
    line = 1 - ramp(abs(bend - .8), .018, .03)
    edge = 1 - ramp(abs(bend - .835), .014, .025)
    return blend(blend(colour, cream, .8 * line), rose, .7 * edge)


def fore(x, y, r, u):
    stripe = 1 - ramp(abs(r - .3 + .03 * cos(u * 5)), .012, .025)
    return blend(margin(ground(x, y, r), r, u), rose, .6 * stripe)


def hind(x, y, r, u):
    return margin(ground(x, y, r), r, u)


EYE = (.45, .3)
lepidopteran("Polyphemus moth", FORE, HIND, fore, hind, ("c89d66", "8a6442", "4b3626"), bulk=1.5, comb=9,
             fore_marks=[spot((.52, -.13), (.045, .038), yellow, 14), spot((.52, -.13), (.028, .023), window, 12)],
             hind_marks=[spot(EYE, (.14, .12), blue, 20), spot(EYE, (.105, .09), ink, 18),
                         spot(EYE, (.07, .06), yellow, 16), spot(EYE, (.042, .036), window, 12)])
