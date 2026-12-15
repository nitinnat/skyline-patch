from math import cos, pi, sin

from mathutils import Matrix

from kit import Plot

# A tile's run of edging stones set on end along the edge, three of a few shapes: a round-topped scallop, a kerb with
# its top corners knocked off and a rough split stone, laid in three `Run`s, each in its own order, for the game to
# pick among tile by tile. Their colour is the game's; here they carry their light and their weather, damp and mossy
# at the foot. Each run's `Far` twin, drawn when the view zooms far out, is the same stones unchamfered.
STONE = (.94, .92, .88)
DEPTH = .1


def scallop(width, high):
    top = [(width / 2 * cos(pi * k / 6), high - .05 + .05 * sin(pi * k / 6)) for k in range(7)]
    return [(-width / 2, -.03), (width / 2, -.03)] + top


def kerb(width, high):
    w, c = width / 2, .02
    return [(-w, -.03), (w, -.03), (w, high - c), (w - c, high), (-w + c, high), (-w, high - c)]


def split(width, high):
    w = width / 2
    return [(-w, -.03), (w, -.03), (w + .005, high * .7), (w * .55, high), (-w * .2, high * .92), (-w * .7, high * 1.04), (-w - .006, high * .6)]


edging = Plot(447)
pick = edging.random
for part, stones in (("Run1", ((scallop, .29, .1), (kerb, .3, .085), (split, .28, .095))),
                     ("Run2", ((kerb, .3, .09), (split, .29, .1), (scallop, .28, .095))),
                     ("Run3", ((split, .28, .1), (scallop, .3, .09), (kerb, .29, .08)))):
    for x, (shape, width, high) in zip((-.33, 0, .33), stones):
        lean = Matrix.Rotation(pick.uniform(-.06, .06), 4, "Z") @ Matrix.Rotation(pick.uniform(-.05, .05), 4, "Y")
        at = (x + pick.uniform(-.01, .01), 0, pick.uniform(-.008, .008))
        toned = pick.getstate()
        for bevel, name in ((.012, part), (0, part + "Far")):
            pick.setstate(toned)
            edging.slab(shape(width, high), DEPTH, at, edging.tone(STONE, .05), lean, bevel=bevel, shade=(.8, 1.06), part=name)
edging.export()
