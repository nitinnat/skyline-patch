import sys
from math import cos, exp, sqrt
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import anuran_legs, assemble, blend, export, orb, rgb, shade, tube

earth, mud, rust, sand = map(rgb, ("6e5238", "3a281c", "8a5636", "b8986a"))
cream, gold, ink = map(rgb, ("ddd2b6", "c9a245", "15110f"))
WARTS = [(.17 * sqrt(i / 34) * 1.3 * cos(i * 2.4), .3 - .62 * i / 34) for i in range(34)]


def mottle(p):
    spots = max(exp(-((p.x - x) ** 2 + (p.y - y) ** 2) / .004) for x, y in WARTS[::2])
    return blend(earth, mud, .75 * spots)


def skin(p):
    stripe = exp(-(p.x / .018) ** 2) * max(0, min(1, (p.z - .2) * 10))
    belly = max(0, min(1, (.08 - p.z) * 14))
    return shade(blend(blend(blend(mottle(p), sand, stripe * .7), cream, belly), earth, .1), p, .045)


def iris(p):
    pupil = exp(-((p.z - .315) / .012) ** 2) * exp(-((p.y + .27) / .03) ** 2)
    return blend(shade(gold, p, .08), ink, max(pupil, max(0, (abs(p.x) - .125) * -40)))


body = tube("Body", [
    (0, .3, .1, 0, 0), (0, .27, .11, .12, .08), (0, .15, .14, .25, .13), (0, 0, .17, .27, .14),
    (0, -.15, .2, .24, .12), (0, -.28, .21, .17, .09), (0, -.37, .2, .08, .05), (0, -.41, .19, 0, 0),
], 16, skin, 1)
parts = [body]
for side in (-1, 1):
    parts += [
        orb("Eye", (side * .12, -.25, .3), (.05, .055, .045), iris, 12, 6),
        orb("Catchlight", (side * .135, -.285, .335), (.012, .01, .01), lambda _: rgb("fff6e6"), 6, 2),
        orb("Brow", (side * .125, -.22, .318), (.05, .045, .018), skin, 10, 4),
        orb("Parotoid gland", (side * .15, -.11, .26), (.045, .085, .035),
            lambda p: shade(blend(rust, earth, .4), p, .05), 10, 4),
    ]
for i, (x, y) in enumerate(WARTS[2:]):
    _, top, _, _ = body.ray_cast((x, y, 1), (0, 0, -1))
    size = .016 + .01 * (i % 3) / 2
    parts.append(orb("Wart", top, (size, size, size * .7),
                     lambda p: shade(blend(rust, earth, .45), p, .05), 6, 3))
parts += anuran_legs(.2, skin, lambda p: shade(blend(sand, earth, .4), p, .03))
assemble("Toad", parts)
# The vocal sac under the chin, apart so it can swell as the toad calls.
throat = (0, -.29, .14)
assemble("Throat", [orb("Throat", throat, (.07, .07, .035), lambda p: shade(blend(cream, sand, .35), p, .02), 12, 5)], throat)
export()
