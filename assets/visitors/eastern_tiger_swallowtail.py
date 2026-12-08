import sys
from math import cos, pi
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, oval, ramp, rgb, spot

gold, sun, ink, blue, rust = map(rgb, ("e6bb3c", "ffe470", "242127", "82aacd", "e0854d"))

FORE = [
    (.06, -.166), (.29, -.373), (.61, -.559), (.92, -.665), (1.089, -.631),
    (1.09, -.559), (.998, -.361), (.918, -.215), (.780, -.074), (.593, .029), (.345, .096), (.079, .093),
]
HIND = [
    (.163, -.032), (.431, -.078), (.644, -.018), (.757, .106), (.778, .218),
    (.72, .333), (.657, .389), (.659, .553), (.602, .760), (.569, .731),
    (.56, .469), (.477, .497), (.368, .521), (.23, .488), (.131, .367), (.068, .218),
]


def fore(x, y, r, u):
    colour = blend(gold, sun, r)
    margin = ramp(r, .88, .045) * ramp(u, .34, .15)
    return blend(colour, ink, margin)


def hind(x, y, r, u):
    margin = ramp(r, .786 if y < .40 else .65, .067) * ramp(u, .12, .16)
    jewels = (1 - ramp(abs(r - .87), .055, .035)) * max(0, cos((u - .02) * 19 * pi)) ** 2
    colour = blend(blend(gold, sun, .6), ink, margin)
    colour = blend(colour, blue, jewels * margin * ramp(y, .23, .12))
    return blend(colour, rust, oval(x, y, (.229, .439), (.077, .044)))


STRIPES = [
    ([(.094, -.161), (.145, -.198), (.166, -.130), (.164, -.042), (.122, .01), (.130, -.086)], ink),
    ([(.239, -.321), (.301, -.369), (.328, -.265), (.321, -.172), (.283, -.083), (.264, -.079), (.277, -.194)], ink),
    ([(.422, -.434), (.510, -.482), (.537, -.382), (.516, -.289), (.466, -.212), (.433, -.187), (.457, -.29)], ink),
    ([(.666, -.55), (.759, -.584), (.773, -.508), (.729, -.414), (.655, -.337), (.615, -.323), (.674, -.453)], ink),
]
TRIM = [spot(center, (.019, .012), sun, 7) for center in (
    (.990, -.520), (.959, -.424), (.919, -.335), (.872, -.246), (.805, -.150),
)]

lepidopteran("Eastern tiger swallowtail", FORE, HIND, fore, hind, ("4c4230", "252328", "1e1b20"),
             fore_marks=STRIPES + TRIM)
