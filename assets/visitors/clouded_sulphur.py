import sys
from math import cos, pi
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, oval, ramp, rgb, spot

lemon, primrose, moss, soot, pink = map(rgb, ("f7e163", "fff19a", "b5b56a", "48463d", "d28d89"))

FORE = [
    (.072, -.154), (.231, -.309), (.47, -.415), (.722, -.431), (.899, -.359),
    (.974, -.237), (.958, -.127), (.809, .014), (.616, .105), (.343, .155), (.07, .116),
]
HIND = [
    (.15, -.031), (.364, -.049), (.59, .007), (.739, .108), (.757, .257),
    (.676, .392), (.533, .483), (.373, .513), (.233, .467), (.112, .353), (.06, .2),
]


def rim(colour, r, u):
    edge = ramp(r, .83 + .025 * cos(u * 22 * pi), .058) * ramp(u, .29, .19) * (1 - ramp(u, .88, .16))
    return blend(blend(colour, soot, edge), pink, .58 * ramp(r, .987, .026))


def fore(x, y, r, u):
    colour = blend(moss, lemon, .5 + .5 * r)
    return rim(colour, r, u)


def hind(x, y, r, u):
    colour = blend(moss, primrose, .45 + .55 * r)
    return rim(blend(colour, lemon, oval(x, y, (.481, .216), (.094, .072))), r, u)


lepidopteran("Clouded sulphur", FORE, HIND, fore, hind, ("b6ac5b", "69663b", "443e30"), bulk=.84,
             fore_marks=[spot((.568, -.203), (.039, .030), soot)])
