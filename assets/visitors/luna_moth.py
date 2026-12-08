import sys
from math import pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, spot

leaf, mint, lime, plum, gold, glass = map(rgb, ("aac97a", "dbefaa", "bfdf91", "763b56", "e5c377", "f4f4d4"))

FORE = [
    (.075, -.171), (.281, -.365), (.559, -.504), (.844, -.587), (1.072, -.626),
    (1.066, -.518), (.992, -.311), (.871, -.151), (.693, -.034), (.46, .04), (.092, .09),
]
HIND = [
    (.17, -.032), (.411, -.065), (.624, -.015), (.753, .076), (.784, .204),
    (.726, .355), (.605, .475), (.519, .621), (.474, .778), (.506, .895),
    (.491, 1.008), (.415, .953), (.388, .838), (.378, .603), (.239, .527), (.129, .413), (.066, .215),
]


def fore(x, y, r, u):
    wash = blend(leaf, mint, .35 + .55 * r)
    edge = ramp(r, .942, .045) * (1 - ramp(u, .41, .09))
    line = (1 - ramp(abs(r - .79 + .03 * sin(u * pi)), .027, .031)) * ramp(u, .34, .19)
    return blend(blend(wash, lime, .54 * line), plum, edge * .93)


def hind(x, y, r, u):
    wash = blend(mint, leaf, .2 + .6 * r)
    hem = ramp(r, .95, .053) * (1 - ramp(y, .59, .17))
    tail = ramp(y, .555, .26)
    return blend(blend(wash, gold, .25 * hem), lime, tail)


def moon(center, radii):
    a, b = radii
    return [spot(center, radii, plum, 14), spot(center, (.76 * a, .72 * b), gold, 14),
            spot((center[0] + .009, center[1] - .004), (.48 * a, .45 * b), glass, 14)]


lepidopteran("Luna moth", FORE, HIND, fore, hind, ("eedca6", "ad9361", "69434c"),
             bulk=1.32, roof=.30, comb=8,
             fore_marks=moon((.5, -.241), (.068, .038)),
             hind_marks=moon((.51, .242), (.077, .057)))
