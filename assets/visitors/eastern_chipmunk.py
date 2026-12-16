import sys
from math import exp, sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, eyes, orb, quill, rgb, shade, tube

soot, grizzle, russet, ochre = map(rgb, ("2b211c", "86684f", "b8622f", "c99a62"))
cream, white, ink = map(rgb, ("ecdcc0", "f5efe4", "15110f"))


def stripes(across, color):
    dark = max(exp(-(across / .022) ** 2), exp(-((across - .075) / .018) ** 2), exp(-((across - .145) / .016) ** 2))
    pale = exp(-((across - .11) / .015) ** 2)
    return blend(blend(color, soot, dark * .9), cream, pale * .85)


def coat(p):
    rump = max(0, min(1, (p.y - .08) * 5))
    color = blend(grizzle, russet, rump * .85)
    back = max(0, min(1, (p.z - .2) * 12)) * max(0, min(1, (p.y + .2) * 8))
    color = blend(color, stripes(abs(p.x), color), back)
    belly = max(0, min(1, (.12 - p.z) * 10))
    return shade(blend(color, white, belly), p, .025)


def face(p):
    eye = exp(-((p.z - .425) / .018) ** 2) * max(0, min(1, (-p.y - .3) * 6))
    brow = exp(-((p.z - .465) / .016) ** 2) * max(0, min(1, (-p.y - .27) * 6))
    cheek = exp(-((p.z - .385) / .02) ** 2) * max(0, min(1, (-p.y - .25) * 6))
    crown = max(0, min(1, (p.z - .47) * 12))
    color = blend(blend(ochre, grizzle, .4), soot, crown * .3)
    color = blend(blend(blend(color, soot, eye * .9), cream, brow * .9), cream, cheek * .8)
    return shade(blend(color, white, max(0, min(1, (.34 - p.z) * 14))), p, .02)


def tail(p):
    edge = max(0, min(1, (abs(p.x) - .045) * 30))
    return shade(blend(blend(grizzle, russet, .3), blend(soot, cream, .5 + .5 * sin(p.z * 60)), edge * .7), p, .03)


body = tube("Body", [
    (0, .33, .14, 0, 0), (0, .3, .15, .1, .11), (0, .2, .17, .17, .16), (0, .06, .19, .17, .17),
    (0, -.08, .24, .14, .15), (0, -.18, .31, .11, .12), (0, -.26, .37, 0, 0),
], 14, coat, 1)
head = tube("Head", [
    (0, -.5, .39, 0, 0), (0, -.49, .392, .03, .03), (0, -.45, .4, .068, .062), (0, -.38, .415, .1, .098),
    (0, -.3, .425, .112, .11), (0, -.22, .415, .1, .1), (0, -.14, .38, 0, 0),
], 14, face, 1)
parts = [body, head]
parts += eyes(head, -.35, .435, (.034, .038, .036), lambda p, side: ink, .3)
for side in (-1, 1):
    parts += [
        orb("Ear", (side * .065, -.25, .51), (.034, .014, .042),
            lambda p: shade(blend(grizzle, soot, max(0, (p.z - .52) * 20)), p, .02), 10, 4),
        orb("Cheek pouch", (side * .07, -.37, .38), (.05, .06, .045), face, 10, 4),
        quill("Foreleg", (side * .07, -.17, .22), (side * .07, -.24, .012), .03, .028,
              lambda p: shade(blend(ochre, cream, .4), p, .02), 8, 3),
        orb("Forepaw", (side * .07, -.26, .014), (.026, .038, .015), lambda p: shade(cream, p, .02), 8, 3),
        orb("Haunch", (side * .11, .17, .13), (.07, .13, .11), coat, 12, 5),
        orb("Hind foot", (side * .11, .04, .022), (.042, .12, .022), lambda p: shade(blend(ochre, cream, .5), p, .02), 10, 4),
    ]
parts += [
    orb("Nose", (0, -.497, .4), (.016, .01, .012), lambda _: rgb("4a3530"), 8, 3),
    tube("Tail", [
        (0, .29, .17, 0, 0), (0, .35, .21, .045, .035), (0, .42, .3, .065, .04), (0, .47, .42, .072, .042),
        (0, .5, .54, .064, .04), (0, .5, .64, 0, 0),
    ], 10, tail, 1),
]
assemble("Chipmunk", parts)
export()
