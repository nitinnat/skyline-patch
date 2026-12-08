import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

slate, grey, snow, dusk, pink = map(rgb, ("525461", "747580", "f6f1e5", "3b3b49", "eebbac"))


def paint(p):
    edge = (-.043 - p.z) * 24 + (-p.y + abs(p.x) * .25) * 2.9
    belly = min(edge, (.16 - p.y) * 7)
    hood = blend(grey, slate, (p.z + .11) * 4 + (-p.y) * 1.5)
    return shade(blend(hood, snow, belly), p, .016)


songbird("Junco", [
    (0, .085, -.327, 0, 0), (0, .075, -.265, .116, .151),
    (0, .036, -.169, .181, .219), (0, -.013, -.052, .186, .242),
    (0, -.091, .056, .157, .207), (0, -.165, .146, .128, .161),
    (0, -.178, .236, .135, .15), (0, -.16, .307, .098, .10),
    (0, -.154, .346, 0, 0),
], paint, (-.242, .226), ((-.3, .176), (-.417, .149), .044, .036, pink),
    ((.168, -.21), (.698, -.33), .033, -.022, lambda p, outer: shade(snow if outer else dusk, p, .018)),
    (.071, -.43, -.033, pink, rgb("997e7c"), .62))
bird_wings((.141, -.028, -.013), .56, slate, grey, dusk, rounded=True)
export()
