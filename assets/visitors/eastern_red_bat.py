import sys
from math import sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, chiropteran, export, rgb, shade

# The eastern red bat, a male: fur brick red to yellowish red, the males redder than the frosted females (Animal
# Diversity Web, https://animaldiversity.org/accounts/Lasiurus_borealis/), a pale patch at each shoulder, short rounded
# ears, and the tail membrane furred above like the body.
brick, rust, frost, cream, umber = map(rgb, ("a5442a", "c9683c", "eadccb", "e8d2b0", "3b2620"))


def fur(p):
    below = max(0, min(1, (-.01 - p.z) * 30))
    tips = max(0, sin(97 * p.x + 71 * p.y) * sin(83 * p.z - 41 * p.x)) ** 3
    shoulder = max(0, 1 - ((abs(p.x) - .075) / .03) ** 2 - ((p.y + .07) / .04) ** 2)
    color = blend(blend(brick, rust, .4 + .3 * below), frost, .22 * tips)
    return shade(blend(color, cream, shoulder * .9), p, .04)


def face(p):
    muzzle = max(0, min(1, (-p.y - .27) * 12))
    return shade(blend(rust, umber, muzzle * .6), p, .03)


def wing_fur(p, color):
    near = max(0, min(1, (.2 - abs(p.x)) * 9)) * max(0, min(1, (p.y + .02) * 8))
    return blend(color, rust, near * .8)


chiropteran("Eastern red bat", fur, face, rgb("3a2a24"), rgb("2e2220"), ears=(.025, .055), tail_fur=fur,
            wing_fur=wing_fur, scale=.92)
export()
