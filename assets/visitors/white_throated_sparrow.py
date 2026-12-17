import sys
from math import cos, exp
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

rust, tawny, soot, snow, grey, lemon, bill, foot = map(rgb, (
    "8a5a3a", "b58a62", "2a2522", "f6f3ea", "9a9a98", "f2c93a", "6f6a66", "c49a86",
))


# The white-striped form: a black-and-white striped crown, yellow lores before the eye, a white throat patch edged
# dark, a plain grey breast and a rusty back streaked black.
def paint(p):
    side = abs(p.x)
    back = blend(rust, soot, max(0, cos(38 * p.x + 9 * p.y)) ** 5 * .6)
    back = blend(back, tawny, max(0, cos(29 * p.x - 6 * p.y)) ** 4 * .4)
    breast = blend(grey, snow, (-.02 - p.z) * 7 + (.02 + p.y) * 3)
    body = blend(back, breast, (-.035 - p.z) * 8 + (-.04 - p.y) * 5)
    head = min(1, max(0, (p.z - .12) * 20))
    stripes = cos(abs(p.x) * 62) if p.z > .2 else -1
    crown = blend(soot, snow, (stripes - .1) * 4) if stripes > -1 else grey
    face = blend(grey, crown, min(1, max(0, (p.z - .23) * 30 + (side < .14) * .5)))
    brow = min(1, max(0, (.03 - abs(p.z - .255)) * 50)) * min(1, max(0, (side - .06) * 20))
    face = blend(face, snow, brow)
    lores = exp(-(((p.y + .27) / .03) ** 2 + ((p.z - .245) / .018) ** 2)) * min(1, max(0, (side - .05) * 30))
    face = blend(face, lemon, lores * 1.6)
    throat = min(1, max(0, (.155 - p.z) * 25)) * min(1, max(0, (p.z - .07) * 25)) * min(1, max(0, (-.15 - p.y) * 20))
    edge = min(1, max(0, (.02 - abs(p.z - .07)) * 60)) * min(1, max(0, (-.17 - p.y) * 20))
    face = blend(blend(face, snow, throat), soot, edge * .7)
    return shade(blend(body, face, head), p, .02)


def wing(span, sweep, color):
    bars = max(1 - abs(span - .28) * 12, 1 - abs(span - .5) * 14)
    return blend(blend(color, soot, max(0, cos(span * 30 - sweep * 9)) ** 3 * .45), snow, (bars - .4) * 2)


songbird("Sparrow", [
    (0, .123, -.319, 0, 0), (0, .114, -.26, .123, .168),
    (0, .057, -.168, .19, .227), (0, .013, -.055, .195, .247),
    (0, -.067, .05, .158, .202), (0, -.16, .132, .122, .152),
    (0, -.183, .21, .135, .143), (0, -.176, .285, .092, .096),
    (0, -.165, .327, 0, 0),
], paint, (-.24, .22), ((-.296, .168), (-.406, .143), .046, .034, bill),
    ((.181, -.19), (.73, -.31), .031, -.018, lambda p, _: shade(blend(rust, soot, .25), p, .04)),
    (.075, -.43, -.025, foot, bill, .62))
bird_wings((.139, -.029, -.015), .57, rust, tawny, soot, motif=wing, rounded=True)
export()
