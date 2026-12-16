import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from math import sin

from sculpt import blend, chiropteran, export, rgb, shade

# The big brown bat: glossy fur from pinkish tan to rich chocolate on the back, paler below, over black, hairless
# wings, ears and face (Animal Diversity Web, https://animaldiversity.org/accounts/Eptesicus_fuscus/).
chocolate, tan, buff, black = map(rgb, ("5a3a26", "93684a", "b8916c", "1d1715"))


def fur(p):
    below = max(0, min(1, (-.01 - p.z) * 30))
    sheen = max(0, sin(61 * p.y + 37 * p.x)) ** 4
    return shade(blend(blend(chocolate, tan, .3 + .35 * sheen), buff, below * .7), p, .05)


def face(p):
    muzzle = max(0, min(1, (-p.y - .26) * 14))
    return shade(blend(blend(chocolate, tan, .3), black, muzzle * .85), p, .03)


chiropteran("Big brown bat", fur, face, rgb("2a201c"), black, ears=(.03, .07))
export()
