import sys
from math import cos, tau
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, insect_wings, orb, quill, rgb, shade

jade, lime, teal, navy, sky, cream = map(rgb, ("52923c", "add85c", "24565b", "263a5c", "6eb9eb", "f0eaba"))


def tail(p):
    seams = max(0, cos(tau * (p.y - .163) / .111)) ** 8
    sides = .35 + 6 * p.z - 3 * abs(p.x)
    return shade(blend(blend(navy, sky, sides + .54), navy, seams * .76 + max(0, p.y - 1.07) * 6), p, .028)


def chest(p):
    saddle = max(0, cos(18 * p.y - 7 * p.z + 23 * abs(p.x))) ** 4
    return shade(blend(jade, lime, .38 + 3 * p.z + .21 * saddle), p, .04)


parts = [
    quill("Blue segmented abdomen", (0, .006, .008), (0, 1.218, -.093),
          .075, .058, tail, 8, 31, .31),
    orb("Green thorax", (0, -.132, .023), (.131, .219, .129), chest, 14, 7),
    orb("Head", (0, -.358, .033), (.167, .121, .131),
        lambda p: shade(blend(jade, lime, .48 + 1.7 * p.z), p, .042), 12, 6),
    orb("Forehead bullseye", (0, -.455, .085), (.058, .032, .045),
        lambda p: blend(navy, cream, ((p.x ** 2 + (p.z - .085) ** 2) ** .5 - .015) * 37), 9, 4),
]
for side in (-1, 1):
    def eye(p):
        gloss = 1 - ((abs(p.x) - .12) / .074) ** 2 - ((p.y + .366) / .073) ** 2
        return shade(blend(blend(teal, jade, .28 + 2 * p.z), cream, gloss * max(0, p.z - .113) * 12), p, .033)

    parts.append(orb("Compound eye", (side * .091, -.356, .069), (.097, .114, .117), eye, 12, 7))
    for i, y in enumerate((-.273, -.172, -.078)):
        knee = (side * (.134 + .017 * i), y - .032, -.131)
        parts.extend([
            quill("Leg", (side * .052, y, -.024), knee, .017, .019, lambda _: teal, 6, 2),
            quill("Tarsus", (side * (.127 + .017 * i), y - .029, -.122),
                  (side * (.198 + .013 * i), y - .104, -.181), .01, .011, lambda _: navy, 5, 2),
        ])

assemble("GreenDarner", parts)
insect_wings((.076, -.18, .105), [
    [(.076, -.23, -.174, .103), (.22, -.287, -.172, .124), (.43, -.324, -.16, .134),
     (.682, -.33, -.16, .149), (.909, -.291, -.145, .156), (1.102, -.221, -.117, .16),
     (1.167, -.17, -.104, .162), (1.18, -.133, -.115, .16)],
    [(.084, -.011, .055, .093), (.238, -.002, .209, .104), (.433, .023, .249, .111),
     (.665, .073, .262, .117), (.872, .129, .279, .123), (1.039, .19, .293, .128),
     (1.112, .242, .293, .131), (1.132, .275, .284, .13)],
], rgb("d4eef0"), rgb("9cadbf"))
export()
