import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import bird_wings, blend, export, rgb, shade, songbird

back, flank, throat, umber, bill, foot = map(rgb, (
    "896042", "ba8c65", "e2c5a0", "584031", "644f43", "b38471",
))


def paint(p):
    pale = max(0, (p.z + .18) * 2) * max(0, (.03 - p.y) * 3)
    body = blend(back, blend(flank, throat, pale), (.15 - p.y) * 4)
    brow = max(0, 1 - abs(p.z - .252 - (p.y + .20) * .15) * 38) * (.035 - p.y) * 2
    return shade(blend(body, throat, brow * .47), p, .026)


def wing(span, sweep, color):
    return blend(color, umber, max(0, cos(span * 31 - sweep * 11)) ** 2 * .46)


songbird("Wren", [
    (0, .08, -.325, 0, 0), (0, .091, -.267, .107, .152),
    (0, .078, -.167, .174, .232), (0, .015, -.063, .18, .238),
    (0, -.066, .042, .145, .205), (0, -.157, .12, .114, .16),
    (0, -.185, .196, .129, .148), (0, -.161, .262, .094, .10),
    (0, -.154, .296, 0, 0),
], paint, (-.239, .213), ((-.299, .169), (-.472, .112), .027, .016, bill),
    ((.202, -.166), (.515, .197), .032, -.017,
     lambda p, _: blend(back, umber, max(0, cos(p.z * 33 + p.y * 5)) ** 2 * .78)),
    (.069, -.43, -.026, foot, bill, .64))
bird_wings((.141, -.023, -.021), .48, back, flank, umber, motif=wing, rounded=True)
export()
