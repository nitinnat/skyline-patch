from kit import Plot

# A clipped hedge one tile long, a little longer so neighbours meet at a corner without a gap: a skin heaped into leafy
# clumps where the shears missed, so its outline is ragged rather than a smooth tube, dark in its creases, under a coat
# of small leaves standing out of it, thickest along the top; its shadow is cast from the plain clipped block. Its
# `BodyFar`, drawn when the view zooms far out, is cut half as finely under fewer, larger leaves covering as much of it.
LONG, HIGH, THICK = 1 + .36 * .7, .72, .36

hedge = Plot(446)
half = (LONG / 2, HIGH / 2, THICK / 2)
skin = hedge.clipped(half, (0, HIGH / 2, 0), .1, .12, .15, .055, 3, arc=2, depth=.86)
hedge.coat(skin, half, 520, .1, .07, low=.08, tilt=.5)
hedge.clipped(half, (0, HIGH / 2, 0), .1, 9, .1, 0, 3, arc=1, part="BodyShadow")
far = hedge.clipped(half, (0, HIGH / 2, 0), .1, .24, .15, .055, 3, arc=1, depth=.86, part="BodyFar")
hedge.coat(far, half, 160, .15, .1, low=.08, part="BodyFar", tilt=.5)
hedge.export()
