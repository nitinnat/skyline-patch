import sys
from math import exp
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import anuran_legs, assemble, blend, export, orb, quill, rgb, shade, tube

leaf, olive, bronze, umber = map(rgb, ("6f9a3a", "5f6a34", "7d6a3c", "3a3020"))
lemon, cream, gold, ink = map(rgb, ("d9c45a", "e8e2cc", "c2a040", "15110f"))
SPOTS = [(.1, .12), (-.12, .06), (.04, -.02), (-.05, .18), (.14, -.06), (-.15, -.07), (.02, .22)]


def skin(p):
    head = max(0, min(1, (-p.y - .16) * 7))
    back = blend(blend(olive, bronze, .5 + .5 * (p.x * 3) ** 2), leaf, head)
    spots = max(exp(-((p.x - x) ** 2 + (p.y - y) ** 2) / .0012) for x, y in SPOTS)
    color = blend(back, umber, .7 * spots * (1 - head))
    throat = max(0, min(1, (.13 - p.z) * 12)) * head
    belly = max(0, min(1, (.08 - p.z) * 14))
    return shade(blend(blend(color, lemon, throat), cream, belly), p, .03)


def legs(p):
    bands = max(0, min(1, (abs((p.y * 14) % 2 - 1) - .5) * 4))
    return shade(blend(blend(olive, bronze, .4), umber, .6 * bands), p, .03)


def iris(p):
    pupil = exp(-((p.z - .345) / .011) ** 2) * exp(-((p.y + .3) / .028) ** 2)
    return blend(shade(gold, p, .08), ink, max(pupil, max(0, (abs(p.x) - .105) * -40)))


body = tube("Body", [
    (0, .28, .12, 0, 0), (0, .25, .13, .11, .08), (0, .14, .16, .2, .12), (0, 0, .2, .21, .13),
    (0, -.14, .24, .19, .11), (0, -.27, .26, .16, .085), (0, -.38, .25, .085, .05), (0, -.43, .24, 0, 0),
], 16, skin, 1)
parts = [body]
for side in (-1, 1):
    parts += [
        orb("Eye", (side * .1, -.28, .33), (.05, .055, .048), iris, 12, 6),
        orb("Catchlight", (side * .115, -.315, .365), (.012, .01, .01), lambda _: rgb("fff6e6"), 6, 2),
        orb("Eardrum", (side * .155, -.19, .27), (.012, .045, .045),
            lambda p: shade(blend(bronze, leaf, .3 - abs(p.z - .27) * 4), p, .02), 10, 4),
        quill("Ridge", (side * .1, -.2, .32), (side * .12, .1, .28), .014, .01,
              lambda p: shade(blend(bronze, leaf, .3), p, .02), 6, 4),
    ]
parts += anuran_legs(.17, legs, lambda p: shade(blend(olive, cream, .3), p, .03), 1.2)
assemble("Frog", parts)
# The vocal sac under the chin, apart so it can swell as the frog calls.
throat = (0, -.3, .185)
assemble("Throat", [orb("Throat", throat, (.06, .055, .03), lambda p: shade(blend(lemon, cream, .4), p, .02), 12, 5)], throat)
export()
