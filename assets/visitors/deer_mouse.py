import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, eyes, orb, quill, rgb, shade, tube

fawn, umber, white = map(rgb, ("a07a58", "5a4231", "f2ede4"))
ink, pink, whisker = map(rgb, ("100d0c", "d6a197", "2a221d"))

# The deer mouse's coat is sharply two-toned: a fawn back darkening along the spine over a clean white belly, and a
# tail as long as its body, dark above and white below.
TAIL = [(.28, .11), (.32, .1), (.45, .07), (.6, .045), (.75, .035), (.88, .04), (.95, .05)]


def coat(p, line=.1):
    back = blend(fawn, umber, max(0, min(1, (p.z - line - .07) * 12)) * .7)
    return shade(blend(white, back, max(0, min(1, (p.z - line) * 22))), p, .025)


def tail_middle(y):
    for (y0, z0), (y1, z1) in zip(TAIL, TAIL[1:], strict=False):
        if y <= y1:
            return z0 + (z1 - z0) * max(0, (y - y0) / (y1 - y0))
    return TAIL[-1][1]


def tail(p):
    return shade(blend(white, umber, max(0, min(1, (p.z - tail_middle(p.y)) * 90 + .5))), p, .02)


body = tube("Body", [
    (0, .3, .12, 0, 0), (0, .27, .12, .08, .08), (0, .17, .13, .12, .11), (0, .03, .13, .12, .11),
    (0, -.1, .12, .1, .095), (0, -.18, .12, 0, 0),
], 14, coat, 1)
head = tube("Head", [
    (0, -.465, .12, 0, 0), (0, -.455, .12, .018, .016), (0, -.4, .13, .045, .042), (0, -.32, .145, .075, .07),
    (0, -.24, .15, .085, .08), (0, -.16, .14, .07, .07), (0, -.1, .13, 0, 0),
], 14, lambda p: coat(p, .115), 1)
parts = [body, head]
parts += eyes(head, -.31, .165, (.028, .032, .03), lambda p, side: ink, .3)
for side in (-1, 1):
    parts += [
        orb("Ear", (side * .058, -.22, .24), (.046, .012, .048),
            lambda p: shade(blend(blend(umber, pink, .35), pink, max(0, (-.225 - p.y) * 60)), p, .02), 10, 4),
        quill("Foreleg", (side * .06, -.1, .07), (side * .065, -.15, .01), .022, .02, lambda p: shade(white, p, .02), 6, 2),
        orb("Forepaw", (side * .065, -.165, .01), (.018, .026, .01), lambda p: shade(blend(white, pink, .3), p, .02), 8, 3),
        orb("Haunch", (side * .085, .16, .1), (.06, .1, .08), coat, 12, 5),
        orb("Hind foot", (side * .09, .1, .014), (.028, .085, .014), lambda p: shade(blend(white, pink, .25), p, .02), 8, 3),
    ]
    for lift in (-.012, .004, .02):
        parts.append(quill("Whisker", (side * .02, -.43, .125 + lift / 2), (side * .15, -.41 + lift, .13 + lift * 1.5),
                           .0025, .0025, lambda _: whisker, 4, 1))
parts += [
    orb("Nose", (0, -.465, .123), (.013, .009, .011), lambda _: pink, 8, 3),
    tube("Tail", [(0, y, z, w, w) for (y, z), w in zip(TAIL, (0, .022, .018, .015, .012, .008, 0), strict=True)], 10, tail, 1),
]
assemble("Deer mouse", parts)
export()
