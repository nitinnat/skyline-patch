import sys
from math import exp, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, eyes, orb, quill, rgb, shade, tube

umber, agouti, fawn, cinnamon = map(rgb, ("4a3a2e", "7d6a57", "b59c7c", "a8643a"))
cream, white, pink, ink = map(rgb, ("e4d8c4", "f7f2ea", "c99b8f", "1d1716"))


def grizzle(p, color):
    ticks = max(0, sin(97 * p.x + 61 * p.y) * sin(83 * p.z - 47 * p.y)) ** 3
    return blend(color, umber, .35 * ticks)


def coat(p):
    belly = max(0, min(1, (.2 - p.z) * 7 + abs(p.x) * -2))
    back = blend(agouti, blend(umber, agouti, .55), max(0, (p.z - .42) * 4))
    nape = exp(-((p.y + .2) / .07) ** 2 - ((p.z - .47) / .07) ** 2)
    return shade(grizzle(p, blend(blend(back, cinnamon, nape * .8), cream, belly)), p, .03)


def face(p):
    muzzle = max(0, min(1, (-p.y - .45) * 9))
    chin = max(0, min(1, (.43 - p.z) * 14))
    cheek = blend(blend(agouti, fawn, .45), cinnamon, .2)
    return shade(grizzle(p, blend(blend(cheek, fawn, muzzle * .7), cream, chin)), p, .025)


def ear(p, side):
    inner = max(0, min(1, (-p.y - .2) * 9 + (abs(p.x) - .1) * -6))
    rim = max(0, min(1, (p.z - .9) * 12))
    return shade(blend(blend(agouti, blend(pink, fawn, .5), inner * .8), umber, rim), p, .02)


body = tube("Body", [
    (0, .42, .24, 0, 0), (0, .39, .25, .13, .15), (0, .3, .26, .22, .23),
    (0, .16, .27, .25, .26), (0, 0, .28, .22, .24), (0, -.13, .33, .17, .2),
    (0, -.23, .42, .13, .15), (0, -.3, .47, 0, 0),
], 14, coat, 1)
head = tube("Head", [
    (0, -.56, .46, 0, 0), (0, -.548, .465, .04, .04), (0, -.51, .475, .08, .08),
    (0, -.44, .495, .11, .115), (0, -.35, .51, .12, .13), (0, -.26, .5, .115, .125),
    (0, -.17, .48, 0, 0),
], 14, face, 1)
parts = [body, head]


def iris(p, side):
    return blend(rgb("3a2416"), ink, .7)


parts += eyes(head, -.4, .54, (.04, .045, .045), iris, .35)
for side in (-1, 1):
    _, rim, normal, _ = head.ray_cast((side, -.4, .54), (-side, 0, 0))
    parts += [
        orb("Eye ring", rim - normal * .022, (.028, .06, .058), lambda _: cream, 12, 5),
        quill("Ear", (side * .05, -.28, .6), (side * .12, -.12, .95), .075, .025,
              lambda p, side=side: ear(p, side), 10, 5, .55),
        quill("Foreleg", (side * .09, -.15, .24), (side * .085, -.25, .015), .042, .038,
              lambda p: shade(blend(fawn, agouti, p.z * 2), p, .02), 8, 3),
        orb("Forepaw", (side * .085, -.28, .02), (.035, .055, .022), lambda p: shade(fawn, p, .02), 8, 3),
        orb("Haunch", (side * .15, .18, .2), (.09, .19, .16), coat, 12, 5),
        orb("Hind foot", (side * .15, 0, .03), (.06, .18, .03),
            lambda p: shade(blend(fawn, cream, p.y * 4), p, .02), 10, 4),
    ]
parts += [
    orb("Nose", (0, -.556, .48), (.022, .012, .016), lambda _: pink, 8, 3),
    orb("Cotton tail", (0, .43, .29), (.075, .07, .08),
        lambda p: shade(blend(white, cream, max(0, (p.z - .35) * 4)), p, .015), 12, 5),
]
assemble("Cottontail", parts)
export()
