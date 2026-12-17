import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

slate, ink, snow, lemon, sooty, foot = map(rgb, ("6e7a8a", "26262c", "f4f2ec", "f5d23a", "3a3b42", "3d3735"))


# A myrtle warbler in breeding dress: blue-grey back streaked black, a black mask and breast, a white throat, and the
# four yellow patches on the crown, each side and the rump.
def paint(p):
    side = abs(p.x)
    back = blend(slate, ink, max(0, cos(46 * p.x + 7 * p.y)) ** 6 * .7 * (p.z > -.02))
    breast = min(1, max(0, (.06 - p.y) * 6)) * min(1, max(0, (.14 - p.z) * 10)) * min(1, max(0, (p.z + .12) * 6))
    under = blend(snow, ink, breast * (.55 + .45 * max(0, cos(52 * p.x))))
    body = blend(back, under, (-.02 - p.z) * 9 + (-.05 - p.y) * 4)
    throat = min(1, max(0, (.17 - p.z) * 30)) * min(1, max(0, (p.z - .1) * 30)) * min(1, max(0, (-.16 - p.y) * 30)) * min(1, max(0, (.09 - side) * 25))
    body = blend(body, snow, throat)
    mask = min(1, max(0, (.065 - abs(p.z - .2)) * 30)) * min(1, max(0, (-.1 - p.y) * 15)) * min(1, max(0, (side - .045) * 25))
    body = blend(body, ink, mask)
    crown = min(1, max(0, (p.z - .3) * 40)) * min(1, max(0, (.035 - side) * 40))
    flank = min(1, max(0, (side - .13) * 20)) * min(1, max(0, (.07 - abs(p.z - .03)) * 25)) * min(1, max(0, (.08 - abs(p.y + .02)) * 20))
    rump = min(1, max(0, (p.y - .07) * 30)) * min(1, max(0, (p.z + .06) * 25)) * min(1, max(0, (.09 - side) * 30))
    return shade(blend(body, lemon, max(crown, flank, rump)), p, .018)


def wing(span, sweep, color):
    bars = max(1 - abs(span - .3) * 12, 1 - abs(span - .5) * 13)
    return blend(color, snow, (bars - .35) * 2.2)


songbird("Warbler", [
    (0, .11, -.322, 0, 0), (0, .1, -.266, .108, .148),
    (0, .05, -.172, .176, .218), (0, .002, -.058, .181, .236),
    (0, -.08, .05, .15, .198), (0, -.168, .134, .113, .15),
    (0, -.19, .214, .124, .136), (0, -.178, .29, .087, .098),
    (0, -.17, .323, 0, 0),
], paint, (-.245, .219), ((-.302, .174), (-.43, .158), .03, .022, ink),
    ((.17, -.2), (.6, -.315), .032, -.012, lambda p, outer: shade(blend(sooty, snow, .7) if outer else sooty, p, .018)),
    (.07, -.43, -.032, foot, ink, .6))
bird_wings((.148, -.034, -.006), .6, slate, rgb("8c97a6"), ink, motif=wing)
export()
