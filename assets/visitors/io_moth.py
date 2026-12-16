import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, spot

# A male io moth: butter-yellow forewings crossed by faint russet lines, and hindwings with a great black eye, its blue
# iris lit by a white glint, inside a rose band along the inner edge.
butter, straw, russet, rose, ink, iris, glint = map(rgb, ("e8c43c", "f2da7a", "a5652f", "c8475a", "1d1a1f", "4f6e9a", "f4f2ea"))

FORE = [
    (.08, -.15), (.25, -.29), (.48, -.39), (.72, -.43), (.9, -.39), (.96, -.28),
    (.92, -.12), (.82, .04), (.68, .17), (.5, .23), (.29, .22), (.08, .13),
]
HIND = [
    (.15, -.02), (.34, -.01), (.55, .09), (.71, .23), (.74, .39), (.66, .53),
    (.5, .6), (.32, .58), (.18, .46), (.08, .27),
]


def fore(x, y, r, u):
    colour = blend(butter, straw, .2 + .3 * r + .1 * cos(18 * y))
    bend = r + .025 * sin(u * 9 * pi)
    lines = 1 - ramp(min(abs(bend - .42), abs(bend - .8)), .02, .045)
    return blend(colour, russet, .55 * lines)


def hind(x, y, r, u):
    colour = blend(butter, straw, .15 + .3 * r)
    band = ramp(r, .84, .08) * ramp(u, .55, .2)
    return blend(colour, rose, .9 * band)


EYE = (.42, .27)
lepidopteran("Io moth", FORE, HIND, fore, hind, ("e2b84a", "9c6b32", "3a2c26"), bulk=1.35, comb=7,
             fore_marks=[spot((.55, -.12), (.03, .025), russet)],
             hind_marks=[spot(EYE, (.135, .115), ink, 18), spot(EYE, (.085, .072), iris, 16),
                         spot((EYE[0] - .01, EYE[1] - .01), (.026, .022), glint, 10)])
