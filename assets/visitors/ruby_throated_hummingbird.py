import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

emerald, moss, pearl, ruby, garnet, ink = map(rgb, ("3e8a4a", "2b5e36", "e9e6dc", "d8233f", "7a0f22", "1e1c1e"))


# An adult male: emerald back and crown, pearly grey below with green flanks, and the ruby gorget that flashes from
# black to red with the light, beneath a black chin.
def paint(p):
    side = abs(p.x)
    back = blend(moss, emerald, .5 + .5 * cos(31 * p.x + 23 * p.y + 11 * p.z))
    under = blend(pearl, emerald, min(1, max(0, (side - .13) * 6)) * .55)
    body = blend(back, under, (-.03 - p.z) * 8 + (-.06 - p.y) * 3)
    gorget = min(1, max(0, (.2 - p.z) * 25)) * min(1, max(0, (p.z - .08) * 25)) * min(1, max(0, (-.12 - p.y) * 18))
    flash = blend(garnet, ruby, .5 + .5 * cos(80 * p.x + 60 * p.z))
    body = blend(body, flash, gorget)
    chin = min(1, max(0, (.035 - abs(p.z - .2)) * 40)) * min(1, max(0, (-.2 - p.y) * 30))
    return shade(blend(body, ink, chin * .8), p, .014)


songbird("Hummingbird", [
    (0, .1, -.3, 0, 0), (0, .09, -.25, .1, .13),
    (0, .04, -.16, .165, .2), (0, -.01, -.05, .17, .215),
    (0, -.08, .05, .14, .18), (0, -.16, .13, .108, .14),
    (0, -.18, .21, .118, .13), (0, -.17, .28, .085, .09),
    (0, -.16, .31, 0, 0),
], paint, (-.24, .215), ((-.3, .19), (-.72, .175), .02, .017, ink),
    ((.16, -.19), (.5, -.25), .03, .06, lambda p, outer: shade(blend(moss, ink, .8 if outer else .4), p, .012)),
    (.05, -.36, -.05, ink, ink, .45, .12))
bird_wings((.14, -.05, .03), .82, moss, rgb("4a5248"), ink)
export()
