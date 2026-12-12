from kit import Plot, Vector, cos, sin, tau

# A flower border's two parts, which the game sets out several to a tile: a low `Clump` of arching leaves, and a
# `Flower` held over it on a short stem, its head at the origin, five petals round a darker heart. Both are light and
# shade for the season's leaf and flower colours.
border = Plot(448)
pick = border.random

turn = pick.uniform(0, tau)
for k in range(9):
    a = turn + tau * (k + pick.uniform(-.2, .2)) / 9
    inner = k % 3 == 0
    border.blade((0, .005, 0), (cos(a), pick.uniform(1.2, 1.6) if inner else pick.uniform(.6, .9), sin(a)), pick.uniform(.13, .19), .055,
                 pick.uniform(.9, 1.1), droop=.3, arch=.14, fold=.25, widest=.55, part="Clump")

border.limb([(0, -.2, 0), (.008, -.1, .004), (0, -.012, 0)], [.007, .006, .005], sides=3, light=.4, part="Flower")
for k in range(5):
    a = tau * k / 5
    border.blade((0, .004, 0), (cos(a), .3, sin(a)), .066, .036, 1.12, droop=.1, fold=.12, widest=.7, warm=.2, part="Flower")
border.tuft((0, .008, 0), (.018, .012, .018), .5, sides=5, rings=1, lumps=0, warm=1, part="Flower")
border.export()
