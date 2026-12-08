import sys
from pathlib import Path
from math import exp, sin

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, bird_wings, blend, export, feet, loft, orb, quill, rgb, shade

brick, vermilion, flame, raspberry = map(rgb, ("a12632", "d6413c", "f65a44", "751e2f"))
mask, bill, gleam = map(rgb, ("28232c", "fa7639", "ffb46b"))


def breast(p):
    glow = exp(-((p.z - .11) / .33) ** 2) * (.37 - p.y * 1.4)
    return shade(blend(brick, flame, glow), p, .034)


body = [loft("Breast and saddle", [
    (0, .18, -.36, 0, 0), (0, .155, -.30, .104, .16),
    (0, .09, -.20, .181, .243), (0, .018, -.061, .211, .28),
    (0, -.079, .104, .18, .23), (0, -.181, .234, .13, .155),
    (0, -.20, .34, 0, 0)
], 10, breast, 1)]


def cheek(p):
    dark = (-p.y - .325) * 36 + (.255 - p.z) * 4 - abs(p.x) * 2
    return shade(blend(blend(vermilion, flame, (p.z - .12) * 1.6), mask, dark), p, .025)


body.append(loft("Cheeks and crest", [
    (0, -.22, .067, 0, 0), (0, -.247, .115, .112, .106),
    (0, -.246, .196, .158, .157), (0, -.234, .294, .162, .143),
    (0, -.203, .363, .127, .107), (0, -.185, .42, .089, .075),
    (0, -.156, .459, .069, .061), (0, -.11, .503, .042, .045),
    (0, -.047, .548, 0, 0)
], 14, cheek))
for side in (-1, 1):
    body.extend([
        orb("Eye", (side * .126, -.345, .268), (.032, .033, .033), lambda _: mask, 9, 4),
        orb("Catchlight", (side * .135, -.368, .281), (.009, .007, .008), lambda _: rgb("efdec6"), 6, 2),
    ])
body.extend([
    quill("Upper mandible", (0, -.352, .233), (0, -.545, .184), .066, .052,
          lambda p: blend(bill, gleam, (p.z - .202) * 15), 10, 4, .4),
    quill("Lower mandible", (0, -.364, .187), (0, -.524, .178), .058, .028, lambda _: bill, 8, 3, .55),
])
for i in range(-2, 3):
    body.append(quill("Tail feather", (i * .027, .186, -.204), (i * .047, .83 - abs(i) * .046, -.325),
                      .037, .015, lambda p: blend(brick, raspberry, .44 + .25 * sin(44 * p.x)), 5, 3))

assemble("Cardinal", body + feet(.083, -.43, -.03, rgb("845c58"), rgb("6e504c")))
bird_wings((.143, -.038, .048), .66, brick, vermilion, raspberry, False)
export()
