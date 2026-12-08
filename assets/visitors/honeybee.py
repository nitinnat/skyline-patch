import sys
from math import cos, tau
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, insect_wings, orb, quill, rgb, shade

ink, chestnut, honey, pollen, shine = map(rgb, ("302022", "683921", "e5a34b", "f4bd55", "d4bb9b"))


def bands(p):
    stripe = (cos(tau * (p.y - .13 + .22 * p.x ** 2) / .138) - .03) * 1.6
    stripe *= min(1, max(0, (.66 - p.y) * 20))
    amber = blend(chestnut, honey, .65 + 1.45 * p.z - .54 * p.y)
    return shade(blend(amber, ink, stripe + max(0, p.y - .57) * 9), p, .04)


parts = [
    quill("Banded abdomen", (0, .045, -.015), (0, .696, -.13), .208, .168, bands, 12, 23, .73),
    orb("Golden thorax", (0, -.062, .006), (.187, .213, .177),
        lambda p: shade(blend(chestnut, honey, .43 + p.z * 2.5), p, .06), 14, 7),
    orb("Head", (0, -.29, -.022), (.144, .126, .132),
        lambda p: shade(blend(ink, chestnut, .48 + 2 * p.z), p, .027), 12, 6),
]
for side in (-1, 1):
    parts.extend([
        orb("Eye", (side * .104, -.337, .008), (.061, .082, .094),
            lambda p: blend(ink, shine, max(0, p.z * 8 - (p.y + .35) ** 2 * 115) ** 3 * .64), 10, 5),
        quill("Antenna base", (side * .047, -.378, .034), (side * .096, -.489, .126),
              .015, .015, lambda _: chestnut, 6, 2),
        quill("Antenna tip", (side * .088, -.470, .119), (side * .145, -.567, .097),
              .013, .015, lambda _: ink, 6, 2),
    ])
    for i, y in enumerate((-.211, -.096, .045)):
        knee = (side * (.209 + .014 * i), y + .026, -.193)
        parts.extend([
            quill("Leg", (side * .086, y, -.066), knee, .026, .029, lambda _: chestnut, 5, 2),
            quill("Foot", (side * .195, y + .019, -.18), (side * .269, y + .109, -.256),
                  .017, .017, lambda _: ink, 5, 1),
        ])
    parts.append(orb("Pollen basket", (side * .225, .105, -.201), (.032, .064, .038),
                     lambda p: shade(pollen, p, .065), 9, 5))

assemble("Honeybee", parts)
insect_wings((.10, -.12, .103), [
    [(.10, -.13, -.085, .10), (.22, -.218, -.025, .14), (.37, -.237, .056, .16),
     (.56, -.185, .127, .168), (.71, -.091, .161, .171), (.778, -.005, .13, .174),
     (.794, .052, .098, .176), (.788, .069, .078, .174)],
    [(.112, -.022, .02, .092), (.258, -.009, .141, .111), (.427, .061, .238, .12),
     (.54, .121, .226, .126), (.581, .165, .193, .131)],
], rgb("ebefdb"), rgb("cfb993"))
export()
