import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, oval, ramp, rgb, spot

dark, bark, scarlet, orange, white, indigo = map(rgb, ("211e24", "55352e", "df412f", "ff7250", "ffeddb", "545c97"))

FORE = [
    (.07, -.159), (.279, -.357), (.61, -.501), (.88, -.532), (.995, -.459),
    (.96, -.317), (.87, -.242), (.837, -.137), (.728, -.017), (.574, .080), (.321, .141), (.081, .123),
]
HIND = [
    (.163, -.043), (.394, -.069), (.601, -.020), (.743, .104), (.755, .209),
    (.721, .314), (.628, .411), (.533, .452), (.421, .501), (.282, .521), (.135, .403), (.066, .211),
]


def fore(x, y, r, u):
    return blend(bark, dark, r)


def hind(x, y, r, u):
    rim = ramp(r, .774, .072) * ramp(u, .23, .18)
    colour = blend(blend(bark, dark, r), blend(scarlet, orange, r * .68), rim)
    colour = blend(colour, dark, ramp(r, .969, .029))
    return blend(colour, indigo, .85 * oval(x, y, (.178, .407), (.076, .036)))


BAND = [
    (.657, -.493), (.766, -.500), (.751, -.420), (.714, -.339),
    (.635, -.240), (.59, -.142), (.551, -.042), (.522, .072), (.410, .111),
    (.428, -.005), (.48, -.134), (.536, -.245), (.591, -.350), (.631, -.430),
]
FORE_SPOTS = [
    ((.802, -.441), (.065, .030)), ((.888, -.428), (.031, .021)), ((.891, -.368), (.026, .018)),
    ((.824, -.313), (.027, .019)), ((.778, -.260), (.024, .017)),
]
HIND_SPOTS = [(.646, .198), (.60, .285), (.526, .364), (.433, .419), (.327, .435)]

lepidopteran("Red admiral", FORE, HIND, fore, hind, ("51372d", "2a2126", "231e27"),
             fore_marks=[(BAND, scarlet), *(spot(center, radii, white) for center, radii in FORE_SPOTS)],
             hind_marks=[spot(center, (.024, .021), dark) for center in HIND_SPOTS])
