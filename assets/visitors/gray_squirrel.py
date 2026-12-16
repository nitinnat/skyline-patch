import sys
from math import sin
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, eyes, orb, quill, rgb, shade, tube

charcoal, slate, silver, tawny = map(rgb, ("34302d", "625d58", "a9a49c", "86684c"))
white, frost, ink = map(rgb, ("f2efe8", "ebe6dc", "15110f"))


def grizzle(p, color):
    ticks = max(0, sin(101 * p.x + 67 * p.y) * sin(89 * p.z - 43 * p.y)) ** 3
    return blend(blend(color, charcoal, .3 * ticks), silver, .12 * max(0, sin(71 * p.y - 53 * p.z)) ** 4)


def coat(p):
    flank = max(0, min(1, (.3 - abs(p.x)) * 3)) * max(0, min(1, (p.z - .15) * 6))
    color = blend(slate, tawny, .45 * flank * (.7 + .3 * sin(p.y * 9)))
    belly = max(0, min(1, (.11 - p.z) * 11))
    return shade(grizzle(p, blend(color, white, belly)), p, .025)


def face(p):
    ring = max(0, min(1, 1 - ((p.y + .35) ** 2 + (p.z - .47) ** 2) / .0012))
    chin = max(0, min(1, (.4 - p.z) * 14))
    color = blend(blend(slate, tawny, .5), white, ring * .65)
    return shade(grizzle(p, blend(color, white, chin)), p, .02)


def tail(p):
    fringe = max(0, min(1, (abs(p.x) - .125) * 18))
    core = blend(blend(slate, tawny, .35), charcoal, .3 * max(0, sin(p.z * 34 + p.y * 20)) ** 2)
    return shade(grizzle(p, blend(core, frost, fringe * .85)), p, .035)


body = tube("Body", [
    (0, .3, .15, 0, 0), (0, .27, .16, .12, .12), (0, .17, .19, .2, .18), (0, .02, .22, .19, .18),
    (0, -.12, .26, .16, .16), (0, -.22, .33, .12, .13), (0, -.29, .39, 0, 0),
], 14, coat, 1)
head = tube("Head", [
    (0, -.52, .41, 0, 0), (0, -.51, .413, .032, .03), (0, -.47, .42, .072, .065), (0, -.4, .44, .108, .1),
    (0, -.31, .45, .12, .115), (0, -.23, .44, .105, .105), (0, -.15, .4, 0, 0),
], 14, face, 1)
parts = [body, head]
parts += eyes(head, -.36, .47, (.036, .042, .04), lambda p, side: ink, .3)
for side in (-1, 1):
    parts += [
        quill("Ear", (side * .06, -.26, .52), (side * .085, -.24, .62), .035, .016,
              lambda p: shade(blend(tawny, slate, .4), p, .02), 8, 3, .6),
        quill("Foreleg", (side * .08, -.2, .24), (side * .08, -.27, .012), .036, .032,
              lambda p: shade(blend(slate, white, .3 * (1 - p.z * 4)), p, .02), 8, 3),
        orb("Forepaw", (side * .08, -.29, .014), (.03, .042, .016), lambda p: shade(silver, p, .02), 8, 3),
        orb("Haunch", (side * .13, .14, .15), (.08, .15, .13), coat, 12, 5),
        orb("Hind foot", (side * .13, 0, .024), (.048, .14, .024), lambda p: shade(blend(slate, tawny, .3), p, .02), 10, 4),
    ]
parts += [
    orb("Nose", (0, -.517, .42), (.018, .011, .013), lambda _: rgb("3d3331"), 8, 3),
    tube("Bushy tail", [
        (0, .24, .16, 0, 0), (0, .32, .17, .07, .05), (0, .42, .25, .12, .08), (0, .48, .4, .155, .1),
        (0, .47, .56, .165, .11), (0, .41, .7, .15, .1), (0, .31, .78, .11, .08), (0, .22, .79, 0, 0),
    ], 14, tail, 1),
]
assemble("Squirrel", parts)
export()
