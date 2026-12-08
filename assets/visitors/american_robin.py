import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

slate, charcoal, rust, flame, cream, ochre, bark = map(rgb, (
    "69605a", "332d30", "b74d2d", "e98040", "f5e9d7", "e8ac32", "7f6354",
))


def paint(p):
    front = (abs(p.x) * .85 - p.y + .08) * 6
    breast = (p.z + .25) * 25
    orange = blend(rust, flame, (-p.y + .16) * 2.5)
    throat = blend(cream, charcoal, max(0, cos(p.x * 80)) * .85)
    front_color = blend(blend(cream, orange, breast), throat, min((p.z - .09) * 22, (-p.y - .20) * 8))
    return shade(blend(blend(slate, front_color, front), charcoal, (p.z - .15) * 27), p, .021)


songbird("Robin", [
    (0, .15, -.295, 0, 0), (0, .116, -.24, .13, .17),
    (0, .047, -.15, .201, .253), (0, -.005, -.036, .217, .265),
    (0, -.097, .065, .178, .208), (0, -.187, .153, .126, .151),
    (0, -.206, .245, .142, .155), (0, -.208, .318, .104, .109),
    (0, -.197, .363, 0, 0),
], paint, (-.263, .246), ((-.305, .194), (-.488, .139), .038, .026, ochre),
    ((.19, -.179), (.734, -.286), .034, -.027, lambda p, _: shade(charcoal, p, .025)),
    (.078, -.43, -.02, bark, bark, .65, .25), cream)
bird_wings((.158, -.007, .015), .69, slate, rgb("837166"), charcoal, rounded=True)
export()
