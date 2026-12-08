import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import blend, lepidopteran, oval, ramp, rgb


slate, iris, sky, fringe = map(rgb, ("4c526e", "818fd1", "afc9fa", "d9ddeb"))

FORE = [
    (.06, -.158), (.235, -.316), (.459, -.414), (.703, -.441), (.873, -.361),
    (.928, -.225), (.903, -.119), (.761, .01), (.538, .097), (.302, .135), (.071, .1),
]
HIND = [
    (.143, -.031), (.339, -.049), (.519, -.01), (.679, .089), (.743, .211),
    (.694, .353), (.583, .447), (.424, .487), (.264, .46), (.136, .378), (.063, .24),
]


def blue(x, y, r, u):
    glow = oval(x, y, (.41, -.16), (.465, .54), 1.5)
    colour = blend(blend(slate, iris, ramp(r, .18, .29)), sky, glow * (.55 + .28 * (1 - u)))
    line = ramp(r, .924, .05) * ramp(u, .19, .18)
    return blend(blend(colour, slate, line * .85), fringe, ramp(r, .991, .025))


lepidopteran("Spring azure", FORE, HIND, blue, blue, ("939ebc", "525878", "303347"), bulk=.76)
