import sys
from math import atan2, cos, exp
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

chestnut, taupe, cream, cocoa, bill, foot = map(rgb, (
    "856048", "9d8c7e", "f3e5ca", "5b382c", "7a5d4c", "ae8274",
))


def paint(p):
    front = (.088 - p.y) * 10
    shaft = cos(17 * atan2(p.x, .02 - p.y))
    streaks = max(0, shaft) ** 2 * exp(-((p.z + .071) / .179) ** 2)
    spot = exp(-((p.x / .071) ** 2 + ((p.z + .031) / .068) ** 2))
    breast = blend(cream, cocoa, max(streaks * .84, spot * .95))
    back = blend(chestnut, cocoa, max(0, cos(53 * p.x + p.y * 15)) ** 2 * .43)
    head = blend(taupe, chestnut, (p.z - .252) * 27)
    stripe = max(1 - abs(p.z - .244 - (p.y + .30) * .18) * 43, 0)
    whisker = max(1 - abs(p.z - .139 + (p.y + .25) * .17) * 40, 0)
    face = blend(blend(head, cream, stripe), cocoa, whisker * .92)
    crown = exp(-(p.x / .039) ** 2) * (p.z - .265) * 10
    return shade(blend(blend(back, breast, front), blend(face, taupe, crown), (p.z - .091) * 25), p, .02)


songbird("Sparrow", [
    (0, .123, -.319, 0, 0), (0, .114, -.26, .12, .167),
    (0, .057, -.168, .188, .225), (0, .013, -.055, .192, .244),
    (0, -.067, .05, .156, .20), (0, -.16, .132, .121, .151),
    (0, -.181, .208, .134, .142), (0, -.174, .283, .09, .094),
    (0, -.163, .323, 0, 0),
], paint, (-.239, .219), ((-.294, .165), (-.408, .138), .046, .032, bill),
    ((.181, -.19), (.69, -.318), .03, -.022, lambda p, _: shade(chestnut, p, .044)),
    (.075, -.43, -.025, foot, bill, .62))
bird_wings((.139, -.029, -.015), .56, chestnut, rgb("a58164"), cocoa, rounded=True)
export()
