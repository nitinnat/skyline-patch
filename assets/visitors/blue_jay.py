import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

blue, azure, navy, ink, chalk, frost = map(rgb, (
    "416cad", "699bdc", "294a7b", "292735", "f5eddf", "cfdae3",
))


def paint(p):
    dorsal = blend(blue, azure, (p.z - .035) * 3.8)
    underside = blend(frost, chalk, (-p.y + .05) * 4)
    body = blend(dorsal, underside, min((.086 - p.y) * 8, (.235 - p.z) * 11))
    cheek = min((p.z - .139) * 38, (.328 - p.z) * 46, (-p.y - .13) * 15)
    collar = (1 - abs(p.z - .115 - (p.y + .28) * .43) * 12) * min(1, (.06 - p.y) * 10)
    bridle = min((-p.y - .343 + abs(p.x) * .27) * 36, (.259 - p.z) * 40)
    return shade(blend(blend(body, chalk, cheek), ink, max(collar, bridle)), p, .016)


def wing(span, sweep, color):
    bar = max(0, cos(span * 31 - sweep * 6)) ** 1.5
    white = max(1 - abs(span - .42) * 8, 1 - abs(span - .72) * 9, (span - .85) * 8)
    return blend(blend(color, ink, bar * .93), chalk, white)


def tail(p, outer):
    barred = blend(blue, ink, max(0, cos(p.y * 32)) ** 2 * .88)
    return blend(barred, chalk, (p.y - .66) * (10 if outer else 4))


songbird("Jay", [
    (0, .165, -.315, 0, 0), (0, .137, -.26, .119, .172),
    (0, .072, -.164, .187, .247), (0, .01, -.048, .197, .264),
    (0, -.069, .057, .165, .214), (0, -.18, .169, .129, .155),
    (0, -.199, .251, .145, .147), (0, -.18, .329, .134, .126),
    (0, -.136, .39, .084, .091), (0, -.085, .444, .039, .050),
    (0, -.007, .53, 0, 0),
], paint, (-.249, .256), ((-.306, .203), (-.501, .154), .045, .036, ink),
    ((.21, -.177), (.863, -.294), .041, -.039, tail),
    (.079, -.43, -.036, rgb("66636b"), ink, .67, .249))
bird_wings((.168, -.026, .035), .72, blue, azure, navy, motif=wing, rounded=True)
export()
