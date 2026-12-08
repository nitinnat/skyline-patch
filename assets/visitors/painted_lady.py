import sys
from math import cos, pi
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, oval, ramp, rgb, spot

ochre, apricot, ink, bark, pearl = map(rgb, ("bf663b", "ffb46c", "332630", "634128", "fff3d5"))

FORE = [
    (.067, -.152), (.278, -.318), (.549, -.459), (.824, -.497), (.942, -.459),
    (.975, -.379), (.931, -.289), (.842, -.202), (.774, -.115), (.642, -.009), (.409, .089), (.084, .096),
]
HIND = [
    (.154, -.023), (.39, -.06), (.584, -.006), (.708, .09), (.746, .233),
    (.694, .348), (.628, .405), (.535, .472), (.419, .5), (.275, .506), (.143, .425), (.066, .238),
]


def fore(x, y, r, u):
    orange = blend(ochre, apricot, .32 + .69 * r)
    apex = ramp(x - .33 * y, .791 + .029 * cos(15 * y), .069)
    checks = max(oval(x, y, center, radii) for center, radii in (
        ((.48, -.259), (.071, .036)), ((.569, -.159), (.063, .041)),
        ((.684, -.093), (.089, .033)), ((.38, .02), (.112, .049)),
    ))
    return blend(orange, blend(bark, ink, r), max(apex, checks))


def hind(x, y, r, u):
    colour = blend(ochre, apricot, r)
    dots = max(oval(x, y, center, radii) for center, radii in (
        ((.657, .229), (.042, .044)), ((.56, .334), (.045, .046)),
        ((.437, .401), (.039, .04)), ((.304, .422), (.037, .035)),
    ))
    chevrons = max(0, cos(24 * pi * u)) ** 2
    line = 1 - ramp(abs(r - .955 + .042 * chevrons), .028, .036)
    return blend(colour, ink, max(dots, .85 * line * ramp(u, .20, .20)))


APEX_SPOTS = [
    ((.675, -.362), (.069, .032)), ((.765, -.312), (.040, .030)),
    ((.809, -.408), (.038, .020)), ((.876, -.352), (.029, .023)),
    ((.835, -.257), (.028, .019)),
]

lepidopteran("Painted lady", FORE, HIND, fore, hind, ("715038", "36272a", "2b2527"), bulk=.94,
             fore_marks=[spot(center, radii, pearl) for center, radii in APEX_SPOTS])
