from kit import Plot

# A box ball clipped round: a skin dark in its depths under a close coat of small leaves, a little flat where the
# shears ran. Its shadow is cast from a plain ball.
box = Plot(449)
half = (.36, .33, .36)
skin = box.clipped(half, (0, .33, 0), .3, .2, .1, .015, 5, arc=2, depth=.72)
box.coat(skin, half, 130, .08, .06, low=.15)
box.tuft((0, .33, 0), (.37, .34, .37), sides=7, rings=3, lumps=0, part="BodyShadow")
box.export()
