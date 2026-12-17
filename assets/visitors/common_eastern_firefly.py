import sys
from math import cos
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, orb, pigment, quill, rgb, shade

# The common eastern firefly: a long, soft-bodied beetle, its head hidden under a shield that is yellow round the edge
# with a rose middle and a black spot, dark brown wing covers edged in pale yellow, and the last segments of its belly
# the pale yellow-green lantern that flashes.
coal, umber, cream, rose, belly, lamp = map(rgb, ("1c1713", "3b2a20", "e9d27a", "d47a7c", "5b5048", "eef3a2"))

lantern = pigment.copy()
lantern.name = "Lantern"
glow = lantern.node_tree.nodes.get("Principled BSDF").inputs
glow["Emission Color"].default_value = (.86, .95, .42, 1)
glow["Emission Strength"].default_value = 1.6


def shield(p):
    rim = min(1, max(0, (((p.x / .2) ** 2 + ((p.y + .29) / .15) ** 2) - .45) * 4))
    spot = max(0, 1 - ((p.x / .045) ** 2 + ((p.y + .3) / .06) ** 2))
    return shade(blend(blend(rose, cream, rim), coal, spot * 1.6), p, .02)


def cover(p):
    margin = max(0, abs(p.x) - .13) * 22 + max(0, .018 - abs(p.x)) * 40
    return shade(blend(blend(umber, coal, .3 + .2 * cos(p.y * 40)), cream, margin), p, .03)


parts = [
    orb("Shield", (0, -.29, .03), (.2, .15, .055), shield, 20, 9),
    orb("Head", (0, -.4, -.035), (.075, .07, .06), lambda p: shade(coal, p, .02), 12, 6),
    quill("Belly", (0, -.16, -.035), (0, .4, -.05), .14, .065,
          lambda p: shade(blend(belly, coal, max(0, cos(p.y * 70)) ** 6 * .5), p, .03), 14, 10, .55),
]
for side in (-1, 1):
    parts.extend([
        quill("Wing cover", (side * .072, -.17, .04), (side * .085, .62, -.005), .095, .034, cover, 14, 14, .35),
        orb("Eye", (side * .055, -.43, -.03), (.035, .035, .035), lambda _: coal, 10, 5),
        quill("Antenna", (side * .03, -.46, -.01), (side * .12, -.68, .02), .012, .012, lambda _: coal, 5, 4),
    ])
    for i, y in enumerate((-.22, -.13, -.04)):
        parts.extend([
            quill("Leg", (side * .06, y, -.06), (side * (.19 + .02 * i), y + .03 * (i - 1), -.1), .016, .016,
                  lambda _: umber, 5, 2),
            quill("Foot", (side * (.18 + .02 * i), y + .03 * (i - 1), -.095),
                  (side * (.24 + .03 * i), y + .08 * (i - 1), -.15), .01, .01, lambda _: coal, 5, 2),
        ])
belly_lamp = quill("Lantern", (0, .3, -.07), (0, .7, -.05), .125, .065,
                   lambda p: blend(lamp, cream, max(0, cos(p.y * 70)) ** 6 * .35), 14, 6, .5)
belly_lamp.data.materials[0] = lantern
parts.append(belly_lamp)

assemble("Firefly", parts)
export()
