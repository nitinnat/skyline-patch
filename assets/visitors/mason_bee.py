import sys
from math import cos, tau
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, insect_wings, orb, quill, rgb, shade

# The blue orchard mason bee: a little stockier than a honeybee and dark metallic blue all over, with pale hair on its
# face and thorax and fine pale fringes on its abdomen, and the pollen it carries in the brush of hairs beneath it.
ink, steel, sheen, fuzz, pollen, shine = map(rgb, ("161a26", "26365e", "4a66a8", "b8ae9a", "e9b84a", "c8d0e6"))


def abdomen(p):
    fringe = max(0, cos(tau * (p.y - .1) / .15)) ** 8 * min(1, max(0, (.6 - p.y) * 12)) * .5
    metal = blend(steel, sheen, .3 + 1.6 * p.z - .3 * p.y)
    return shade(blend(blend(metal, fuzz, fringe), pollen, max(0, -.08 - p.z) * 9), p, .035)


parts = [
    quill("Metallic abdomen", (0, .05, -.02), (0, .62, -.11), .225, .18, abdomen, 12, 20, .8),
    orb("Hairy thorax", (0, -.06, .006), (.195, .2, .18), lambda p: shade(blend(blend(ink, steel, .5 + p.z * 2), fuzz, .35 + p.z), p, .07), 14, 7),
    orb("Head", (0, -.28, -.02), (.15, .124, .135), lambda p: shade(blend(steel, fuzz, max(0, -.33 - p.y) * 7), p, .03), 12, 6),
]
for side in (-1, 1):
    parts.extend([
        orb("Eye", (side * .108, -.322, .01), (.055, .078, .09),
            lambda p: blend(ink, shine, max(0, p.z * 8 - (p.y + .34) ** 2 * 115) ** 3 * .6), 10, 5),
        quill("Antenna base", (side * .045, -.37, .03), (side * .09, -.47, .11), .014, .014, lambda _: ink, 6, 2),
        quill("Antenna tip", (side * .084, -.455, .105), (side * .14, -.55, .08), .012, .014, lambda _: ink, 6, 2),
    ])
    for i, y in enumerate((-.2, -.09, .05)):
        knee = (side * (.205 + .014 * i), y + .026, -.19)
        parts.extend([
            quill("Leg", (side * .086, y, -.066), knee, .027, .03, lambda _: ink, 5, 2),
            quill("Foot", (side * .19, y + .019, -.178), (side * .262, y + .105, -.25), .017, .017, lambda _: ink, 5, 1),
        ])

assemble("Mason bee", parts)
insect_wings((.10, -.12, .1), [
    [(.10, -.13, -.085, .10), (.22, -.21, -.025, .14), (.36, -.228, .05, .155),
     (.53, -.18, .12, .162), (.67, -.09, .15, .165), (.735, -.005, .123, .168),
     (.75, .048, .092, .17), (.744, .064, .074, .168)],
    [(.112, -.022, .02, .09), (.25, -.009, .135, .108), (.41, .058, .226, .116),
     (.515, .115, .214, .122), (.552, .157, .183, .127)],
], rgb("d6dbe6"), rgb("8a8fa0"))
export()
