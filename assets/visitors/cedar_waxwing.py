import sys
from math import exp
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

fawn, cinnamon, slate, butter, ink, snow, lemon, wax = map(rgb, (
    "a98a6a", "8d6a4d", "7a7c80", "efe2a2", "1f1c1e", "f3ede1", "f6d23c", "d22a2a",
))


# Silky fawn shading to grey on the rump and butter on the belly, a swept-back crest, and the black mask edged white.
def paint(p):
    side = abs(p.x)
    body = blend(cinnamon, fawn, (p.z + .05) * 3 + (-p.y) * 1.5)
    body = blend(body, slate, (p.y - .02) * 9 + (p.z + .1) * 2)
    body = blend(body, butter, (-.04 - p.z) * 7 + (.02 - p.y) * 2)
    band = abs(p.z - .225 + (p.y + .25) * .35)
    mask = min(1, max(0, (.05 - band) * 35)) * min(1, max(0, (side - .04) * 25)) * min(1, max(0, (-.1 - p.y) * 15))
    rim = min(1, max(0, (.02 - abs(band - .065)) * 50)) * min(1, max(0, (side - .04) * 25))
    chin = exp(-(((p.y + .27) / .06) ** 2 + ((p.z - .15) / .04) ** 2)) * (side < .1)
    face = blend(blend(body, snow, rim * (-.13 - p.y) * 9), ink, max(mask, chin))
    return shade(face, p, .014)


def wing(span, sweep, color):
    tip = min(1, max(0, (sweep - .32) * 40)) * min(1, max(0, (.75 - span) * 8)) * min(1, max(0, (span - .2) * 8))
    return blend(color, wax, tip)


def tail(p, outer):
    band = min(1, max(0, (p.y - .58) * 40))
    return shade(blend(blend(slate, ink, .35), lemon, band), p, .016)


songbird("Waxwing", [
    (0, .11, -.33, 0, 0), (0, .1, -.27, .115, .156),
    (0, .045, -.17, .185, .225), (0, -.006, -.055, .19, .246),
    (0, -.085, .054, .155, .204), (0, -.17, .136, .117, .152),
    (0, -.19, .22, .126, .14), (0, -.16, .31, .085, .095),
    (0, -.09, .38, .04, .035), (0, -.02, .42, 0, 0),
], paint, (-.245, .225), ((-.3, .175), (-.39, .16), .04, .032, ink),
    ((.17, -.2), (.64, -.3), .036, 0, tail),
    (.07, -.43, -.03, ink, ink, .6))
bird_wings((.15, -.036, .0), .64, slate, rgb("8d8f93"), cinnamon, motif=wing)
export()
