from kit import Plot

# A clipped hedge one tile long, a little longer so neighbours meet at a corner without a gap: a skin swelling a little
# where the shears missed, dark in its depths, under a close coat of small leaves; its shadow is cast from the plain
# clipped block.
LONG, HIGH, THICK = 1 + .36 * .7, .72, .36

hedge = Plot(446)
half = (LONG / 2, HIGH / 2, THICK / 2)
skin = hedge.clipped(half, (0, HIGH / 2, 0), .1, .25, .1, .015, 3, arc=1, depth=.72)
hedge.coat(skin, half, 220, .09, .065, low=.1)
hedge.clipped(half, (0, HIGH / 2, 0), .1, 9, .1, 0, 3, arc=1, part="BodyShadow")
hedge.export()
