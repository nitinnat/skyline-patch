import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb

biscuit, ivory, smoke, umber = map(rgb, ("ad9f87", "e0d5ba", "867964", "635a51"))

FORE = [
    (.077, -.146), (.226, -.249), (.474, -.315), (.695, -.315), (.854, -.269),
    (.927, -.177), (.891, -.07), (.78, .046), (.652, .158), (.472, .23), (.243, .208), (.075, .139),
]
HIND = [
    (.15, -.013), (.322, -.004), (.493, .058), (.626, .176), (.66, .286),
    (.603, .383), (.475, .464), (.272, .451), (.145, .357), (.065, .187),
]


def fore(x, y, r, u):
    grey = blend(smoke, biscuit, .51 + r * .36 + .13 * sin(21 * x + 18 * y))
    bend = r + .025 * cos(u * 11 * pi) + .022 * sin(u * 20 * pi)
    waves = 1 - ramp(min(abs(bend - .32), abs(bend - .61), abs(bend - .81)), .035, .060)
    colour = blend(grey, umber, .62 * waves)
    fringe = .62 + .32 * cos(u * 30 * pi)
    return blend(colour, ivory, ramp(r, .982, .031) * fringe)


def hind(x, y, r, u):
    tracing = (1 - ramp(abs(r - .74 + .038 * sin(u * 10 * pi)), .038, .067)) * .74
    return blend(blend(biscuit, ivory, .48 + .39 * r), smoke, tracing)


lepidopteran("Winter moth", FORE, HIND, fore, hind, ("aba18e", "6e6459", "453e3b"), bulk=.94, roof=.51)
