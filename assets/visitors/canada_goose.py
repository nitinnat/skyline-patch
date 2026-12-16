import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, bird_wings, blend, export, orb, quill, rgb, shade, tube

umber, fawn, cream, snow, ink, catchlight = map(rgb, ("7d6c5a", "a8977f", "dcd2c2", "f4f2ec", "1d1b1c", "f2e9d8"))


# A Canada goose in flight, neck outstretched: a barred brown back, a pale breast, the white undertail, and the black
# neck and head with the white chinstrap.
def paint(p):
    side = abs(p.x)
    bars = max(0, cos(70 * p.y + 8 * side)) ** 3 * .35
    back = blend(umber, blend(umber, ink, .4), bars)
    body = blend(back, blend(fawn, cream, (-.2 - p.y) * 2), (.03 - p.z) * 8)
    body = blend(body, snow, min(1, max(0, (p.y - .6) * 14)) * min(1, max(0, (.06 - p.z) * 20)))
    body = blend(body, ink, min(1, max(0, (p.y - .84) * 25)))
    neck = min(1, max(0, (-.32 - p.y) * 18))
    strap = min(1, max(0, (.03 - abs(p.y + .95)) * 60)) * min(1, max(0, (.15 - p.z) * 40)) * min(1, max(0, (side - .025) * 40))
    return shade(blend(blend(body, ink, neck), snow, strap), p, .02)


head = tube("Plumage", [
    (0, .97, .03, 0, 0), (0, .88, .04, .07, .05), (0, .7, .05, .19, .15),
    (0, .42, .06, .26, .21), (0, .12, .07, .27, .22), (0, -.16, .08, .2, .17),
    (0, -.34, .1, .095, .09), (0, -.56, .12, .066, .07), (0, -.8, .13, .066, .068),
    (0, -.92, .14, .088, .082), (0, -1.02, .14, .078, .07), (0, -1.08, .13, 0, 0),
], 14, paint, 1)
parts = [head, quill("Bill", (0, -1.06, .13), (0, -1.21, .11), .042, .03, lambda p: shade(ink, p, .015), 10, 4, .42)]
for side in (-1, 1):
    parts += [
        orb("Eye", (side * .066, -.99, .165), (.018, .02, .02), lambda _: ink, 8, 4),
        orb("Catchlight", (side * .078, -1.0, .172), (.005, .005, .006), lambda _: catchlight, 6, 2),
    ]
assemble("Goose", parts)
bird_wings((.18, -.1, .12), 1.5, umber, fawn, ink)
export()
