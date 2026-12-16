import sys
from math import cos, pi, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, ramp, rgb, shade

# A five-spotted hawk moth, the tomato hornworm's moth: long narrow forewings in ash and charcoal with jagged dark
# lines, small hindwings barred black and white, and a stout grey body with five yellow spots down each side.
ash, smoke, char, chalk, yellow = map(rgb, ("9b9891", "c2beb4", "3c3a38", "e6e1d6", "e4b93a"))

FORE = [
    (.07, -.12), (.25, -.2), (.5, -.27), (.75, -.33), (1.0, -.38), (1.08, -.36),
    (1.02, -.26), (.88, -.15), (.68, -.06), (.45, .02), (.25, .06), (.07, .08),
]
HIND = [
    (.12, -.02), (.3, -.02), (.47, .03), (.58, .12), (.56, .22), (.44, .28),
    (.29, .28), (.16, .22), (.07, .12),
]


def fore(x, y, r, u):
    colour = blend(ash, smoke, .45 + .3 * sin(26 * x - 12 * y) * cos(17 * y))
    bend = r + .03 * sin(u * 15 * pi)
    zigzag = 1 - ramp(min(abs(bend - .3), abs(bend - .58), abs(bend - .86)), .014, .03)
    streak = 1 - ramp(abs(y + .06 + .14 * x - .02 * sin(31 * x)), .018, .03)
    return blend(colour, char, .75 * max(zigzag, .6 * streak))


def hind(x, y, r, u):
    bands = .5 + .5 * cos(r * 3.4 * pi)
    return blend(blend(chalk, char, ramp(bands, .5, .3)), ash, .25)


def abdomen(p):
    grey = blend(char, ash, .5 + 2.4 * p.z + .1 * cos(134 * p.y))
    segment = abs(((p.y + .07) / .088) % 1 - .5)
    spots = (1 - ramp(segment, .2, .08)) * ramp(abs(p.x), .03, .015) * (1 - ramp(p.y, .39, .04)) * ramp(p.y, -.04, .04)
    return shade(blend(grey, yellow, spots), p, .045)


lepidopteran("Five-spotted hawk moth", FORE, HIND, fore, hind, ("a29e97", "5e5b57", "2a2827"), bulk=1.75, roof=.18,
             abdomen=abdomen)
