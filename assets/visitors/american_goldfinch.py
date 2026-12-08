import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

lemon, saffron, soot, cream, peach = map(rgb, ("ffdb3d", "e8b32c", "2c2730", "fff3da", "e8a176"))


def paint(p):
    gold = blend(saffron, lemon, (.14 - p.y) * 2.45)
    rump = (p.y - .103) * 13 + (-p.z - .135) * 7
    forehead = (-p.y - .235) * 35 + (p.z - .264) * 21
    cap = min((p.z - .225) * 43, forehead)
    return shade(blend(blend(gold, cream, rump), soot, cap), p, .02)


def wing(span, sweep, color):
    bars = max(1 - abs(span - .26) * 9, 1 - abs(span - .54) * 11)
    return blend(color, cream, (bars - .3) * 2.4)


songbird("Goldfinch", [
    (0, .106, -.328, 0, 0), (0, .086, -.275, .112, .151),
    (0, .021, -.181, .187, .226), (0, -.026, -.07, .192, .241),
    (0, -.104, .044, .156, .201), (0, -.174, .127, .118, .153),
    (0, -.197, .213, .128, .139), (0, -.195, .293, .091, .106),
    (0, -.19, .326, 0, 0),
], paint, (-.251, .217), ((-.302, .174), (-.408, .154), .050, .039, peach),
    ((.166, -.207), (.492, -.34), .034, .026, lambda p, outer: blend(soot, cream, .65 if outer else 0)),
    (.071, -.43, -.035, peach, rgb("9d745e"), .62))
bird_wings((.155, -.041, .002), .65, soot, rgb("45404a"), soot, motif=wing, rounded=True)
export()
