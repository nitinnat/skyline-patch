from kit import Plot, Vector, cos, sin, tau

# A flowering shrub, a bigleaf hydrangea (Hydrangea macrophylla), deciduous: a loose mound of broad leaves on a few
# stems, its `Bloom` of domed flower heads held over the leaves in summer, and the bare `Twigs` it stands as in winter
# (https://plants.ces.ncsu.edu/plants/hydrangea-macrophylla/). Leaves, flowers and twigs are light and shade
# for the season's leaf, bloom and bark colours. Its leaves cast their shadow from a plain mound.
shrub = Plot(450)
pick = shrub.random
half = (.42, .3, .42)
skin = shrub.clipped(half, (0, .3, 0), .3, .25, .12, .04, 7, arc=2, depth=.7)
shrub.coat(skin, half, 90, .13, .085, low=.15)

for k in range(9):
    a = tau * (k + pick.uniform(-.25, .25)) / 9
    reach = pick.uniform(.15, .4)
    at, facing = skin((cos(a) * reach, .3 - reach * .4, sin(a) * reach))
    size = pick.uniform(.075, .095)
    shrub.tuft(at + facing * size * .35, (size, size * .75, size), pick.uniform(1, 1.12), sides=6, rings=2, lumps=.12, warm=.2, part="Bloom")

for k in range(8):
    a = tau * (k + pick.uniform(-.2, .2)) / 8
    out = Vector((cos(a), 0, sin(a)))
    reach, rise = pick.uniform(.26, .4), pick.uniform(.45, .62)
    stem = [Vector((0, 0, 0)) + out * .03, out * reach * .45 + Vector((0, rise * .55, 0)), out * reach + Vector((0, rise, 0))]
    shrub.limb(stem, [.016, .011, 0], sides=3, part="Twigs")
    for share in (.5, .8):
        fork = stem[1].lerp(stem[2], share - .3)
        aim = (out.cross(Vector((0, 1, 0))) * pick.choice((-1, 1)) * .7 + out * .4 + Vector((0, .8, 0))).normalized()
        shrub.limb([fork, fork + aim * pick.uniform(.1, .16)], [.007, 0], sides=3, part="Twigs")
shrub.tuft((0, .3, 0), (.44, .32, .44), sides=7, rings=3, lumps=0, part="BodyShadow")
shrub.export()
