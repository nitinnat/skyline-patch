import sys
from math import cos, exp, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, bird_wings, blend, export, feet, loft, orb, quill, rgb, shade

smoke, ash, bark, pearl, ink, gold = map(rgb, (
    "807b7e", "a6a1a0", "655850", "e4d9c7", "38303a", "ecc044",
))


def plumage(p):
    front = (.08 - p.y) * 5
    shaft = max(0, cos(p.x * 64 + .4 * sin(p.z * 17))) ** 6
    branch = max(0, cos(p.z * 58 + abs(p.x) * 22)) ** 4
    mottled = blend(blend(smoke, pearl, front * .84), bark, .62 * shaft + .22 * branch)
    return shade(mottled, p, .031)


def face(p):
    rim = (((abs(p.x) - .109) / .136) ** 2 + ((p.z - .422) / .147) ** 2) ** .5
    disc = blend(pearl, bark, (rim - .52) * .94 + .11)
    return shade(blend(smoke, disc, (-p.y - .19) * 11), p, .025)


body = [
    loft("Breast and back", [
        (0, .086, -.344, 0, 0), (0, .084, -.282, .178, .165),
        (0, .057, -.127, .251, .21), (0, .027, .055, .264, .223),
        (0, -.025, .218, .242, .192), (0, -.075, .348, .191, .143),
        (0, -.1, .416, 0, 0),
    ], 11, plumage, 1),
    loft("Facial discs", [
        (0, -.129, .216, 0, 0), (0, -.139, .28, .186, .126),
        (0, -.137, .376, .248, .193), (0, -.135, .486, .248, .193),
        (0, -.108, .561, .213, .155), (0, -.084, .617, .148, .106),
        (0, -.065, .649, 0, 0),
    ], 12, face, 1),
]
for side in (-1, 1):
    def iris(p):
        radial = (((p.x - side * .111) / .052) ** 2 + ((p.z - .435) / .055) ** 2) ** .5
        return blend(ink, gold, (radial - .43) * 11) if p.y < -.31 else ink

    body.extend([
        orb("Golden eye", (side * .111, -.303, .435), (.055, .032, .056), iris, 12, 5),
        orb("Catchlight", (side * .111 - .014, -.332, .451), (.009, .006, .009), lambda _: pearl, 6, 2),
        quill("Brow", (side * .019, -.316, .469), (side * .212, -.265, .504),
              .035, .021, lambda p: shade(blend(pearl, ash, (abs(p.x) - .081) * 8), p, .023), 8),
        quill("Ear tuft", (side * .139, -.098, .534), (side * .24, -.059, .707),
              .071, .042, lambda p: shade(blend(ash, bark, (p.z - .567) * 7), p, .027), 8, 5),
    ])
body.append(quill("Hooked olive bill", (0, -.295, .405), (0, -.394, .329), .037, .032,
                  lambda p: shade(blend(rgb("aea181"), bark, (.378 - p.z) * 13), p, .018), 8, 4))
for i in range(-2, 3):
    body.append(quill("Short barred tail", (i * .028, .138, -.174), (i * .042, .501 - abs(i) * .026, -.323),
                      .038, .017, lambda p: blend(smoke, bark, .35 + .33 * cos(p.y * 48)), 6, 4))

assemble("Screech-owl", body + feet(.092, -.43, -.008, ash, bark, .88))
bird_wings((.184, -.01, .135), .72, smoke, ash, bark, True, rounded=True)
export()
