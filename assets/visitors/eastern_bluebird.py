import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

blue, azure, navy, russet, apricot, cream, bill = map(rgb, (
    "3265aa", "528fe0", "2a4677", "ad5336", "df9057", "f5e6cc", "3b353b",
))


def paint(p):
    back = blend(blue, azure, (p.z + .075) * 2 + (-p.y) * .82)
    orange = blend(russet, apricot, (-p.y + .08) * 2.5)
    breast = blend(cream, orange, (p.z + .158) * 21)
    front = min((.10 - p.y + .23 * abs(p.x)) * 7, (.187 - p.z) * 24 - abs(p.x) * 3)
    return shade(blend(back, breast, front), p, .021)


songbird("Bluebird", [
    (0, .104, -.325, 0, 0), (0, .079, -.267, .122, .152),
    (0, .040, -.17, .198, .222), (0, -.021, -.054, .206, .245),
    (0, -.092, .055, .178, .218), (0, -.159, .154, .142, .172),
    (0, -.178, .251, .146, .159), (0, -.162, .333, .103, .11),
    (0, -.15, .371, 0, 0),
], paint, (-.247, .245), ((-.316, .202), (-.441, .168), .033, .023, bill),
    ((.162, -.208), (.576, -.318), .033, -.02, lambda p, _: shade(blue, p, .037)),
    (.075, -.43, -.04, bill, bill, .65))
bird_wings((.15, -.032, -.017), .61, blue, azure, navy, rounded=True)
export()
