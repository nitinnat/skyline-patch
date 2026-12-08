import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, spot

bark, ash, chalk, cocoa = map(rgb, ("987b69", "bea68e", "d8c3aa", "584641"))

FORE = [
    (.078, -.15), (.214, -.196), (.457, -.241), (.699, -.237), (.897, -.175),
    (.956, -.108), (.899, .046), (.806, .181), (.711, .297), (.574, .351), (.343, .291), (.075, .155),
]
HIND = [
    (.155, .007), (.341, .017), (.54, .121), (.648, .263), (.605, .414),
    (.472, .51), (.309, .512), (.185, .438), (.092, .305), (.058, .172),
]


def fore(x, y, r, u):
    mottling = .55 + .25 * cos(22 * y + x * 12) + .19 * sin(x * 28 - y * 31)
    colour = blend(bark, ash, mottling)
    bend = r + .03 * sin(u * 13 * pi) + .019 * sin(u * 23 * pi)
    etched = 1 - ramp(min(abs(bend - .37), abs(bend - .81)), .028, .057)
    colour = blend(colour, cocoa, .61 * etched)
    colour = blend(colour, chalk, .65 * (1 - ramp(abs(bend - .86), .025, .047)))
    return colour


def hind(x, y, r, u):
    return blend(blend(chalk, ash, r), bark, .72 * ramp(r, .837, .21))


RENIFORM = [
    (.505, -.065), (.552, -.062), (.588, -.046), (.594, -.023), (.563, -.011),
    (.559, .009), (.58, .034), (.585, .058), (.559, .074), (.521, .067), (.490, .032), (.483, -.018),
]
INNER = [(.537 + .69 * (x - .537), .69 * y) for x, y in RENIFORM]

lepidopteran("Miller moth", FORE, HIND, fore, hind, ("aa8c73", "68564d", "483a37"), bulk=1.24, roof=.59,
             fore_marks=[(RENIFORM, cocoa), (INNER, ash), spot((.366, -.018), (.029, .026), bark)])
