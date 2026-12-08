import sys
from pathlib import Path
from math import cos, exp, sin

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, bird_wings, blend, export, feet, loft, orb, quill, rgb, shade

bark, umber, tawny = map(rgb, ("5c3d2f", "845e45", "c29969"))
buff, cream, soot, gold = map(rgb, ("dbb787", "f2dfbc", "32262a", "f7bb39"))


def mantle(p):
    breast = max(0, min(1, (-p.y + .02) * 7))
    barred = max(0, cos(52 * p.z + 24 * p.x ** 2 + .5 * sin(22 * p.x))) ** 4
    down = blend(buff, bark, .79 * barred)
    bib = exp(-((p.z - .34) / .10) ** 2) * breast
    return shade(blend(blend(umber, down, breast), cream, bib), p, .037)


body = [loft("Mantle and breast", [
    (0, .08, -.365, 0, 0), (0, .10, -.29, .21, .17),
    (0, .065, -.10, .305, .255), (0, .025, .12, .319, .275),
    (0, -.045, .295, .292, .249), (0, -.105, .44, .242, .184),
    (0, -.11, .54, 0, 0),
], 9, mantle, 1)]


def face(p):
    eye = abs(p.x) - .121
    rim = ((eye / .18) ** 2 + ((p.z - .522) / .171) ** 2) ** .5
    frontal = max(0, min(1, (-p.y - .201) * 19))
    disc = blend(tawny, cream, max(0, 1 - rim) * .65 + .19)
    disc = blend(disc, bark, max(0, (rim - .80) * 2.7))
    return shade(blend(umber, disc, frontal), p, .032)


body.append(loft("Facial ruff", [
    (0, -.14, .29, 0, 0), (0, -.15, .365, .19, .144),
    (0, -.145, .45, .286, .203), (0, -.14, .57, .302, .221),
    (0, -.12, .685, .238, .17), (0, -.09, .75, .15, .10),
    (0, -.08, .773, 0, 0),
], 16, face))
for side in (-1, 1):
    def iris(p):
        radial = (((p.x - side * .116) / .059) ** 2 + ((p.z - .546) / .061) ** 2) ** .5
        return blend(soot, shade(gold, p, .045), (radial - .42) * 11) if p.y < -.345 else soot
    body.extend([
        orb("Golden eye", (side * .116, -.342, .546), (.062, .031, .065), iris, 12, 5),
        orb("Catchlight", (side * .116 - .013, -.371, .560), (.009, .005, .009), lambda _: cream, 6, 2),
        quill("Brow", (side * .021, -.343, .570), (side * .246, -.258, .643), .037, .025,
              lambda p: shade(blend(cream, bark, (abs(p.x) - .14) * 6), p, .023), 6, 4),
        quill("Ear tuft", (side * .134, -.10, .635), (side * .307, -.038, .870), .076, .046,
              lambda p: shade(blend(tawny, soot, (p.z - .63) * 4.5), p, .033), 8, 4),
    ])
body += [
    quill("Upper bill", (0, -.308, .503), (0, -.445, .441), .041, .039, lambda p: shade(soot, p, .03), 8, 3),
    quill("Hook", (0, -.416, .469), (0, -.423, .407), .022, .016, lambda _: soot, 6, 2),
]
for i in range(-2, 3):
    body.append(quill("Barred tail", (i * .036, .14, -.14), (i * .066, .57 - abs(i) * .038, -.31),
                      .052, .02, lambda p: blend(bark, tawny, .3 + .25 * sin(p.y * 52)), 6, 3))

assemble("Owl", body + feet(.105, -.43, -.012, buff, rgb("978775")))
bird_wings((.205, -.006, .193), .89, umber, tawny, bark, True)
export()
