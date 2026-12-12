from kit import Plot, Vector, cos, sin, tau, tone

# A slim upright conifer, evergreen: a short trunk under tiers of layered boughs, each tier a skirt of sprays that run
# out from the trunk in a shelf and then hang, ragged at its rim, lighter at the tips and dark beneath, narrowing to a
# leader. Snow lies on the shelves and slides off the hanging sprays, so the tree keeps its green in winter. Light and
# shade for the pine colour; its shadow is cast from a plain stack of cones.
SPRAYS = 6
TIERS = 6
HANG = 2

tree = Plot(451)
pick = tree.random
tree.limb([(0, -.02, 0), (0, .3, 0)], [.05, .04], sides=6, light=.55)
tree.lathe([(.07, .12, tone(.42)), (.05, 1.3, tone(.5)), (.001, 1.52, tone(.6))], (0, 0, 0), sides=6)


def tier(base, radius, drop, spin):
    top = base + drop * 1.3
    vertices, colors = [], []
    for i in range(SPRAYS * 2):
        a = spin + tau * (i + pick.uniform(-.15, .15)) / (SPRAYS * 2)
        tip = i % 2 == 0
        reach = radius * (pick.uniform(.95, 1.08) if tip else pick.uniform(.66, .76))
        out = Vector((cos(a), 0, sin(a)))
        shelf = base + drop * (.45 if tip else .6)
        hang = (reach - reach * .55) * HANG * (1 if tip else .7)
        vertices += [out * radius * .22 + Vector((0, top, 0)), out * reach * .55 + Vector((0, shelf, 0)),
                     out * reach + Vector((0, shelf - hang, 0)), out * radius * .3 + Vector((0, base + drop * .35, 0))]
        light = pick.uniform(.94, 1.08)
        colors += [tone(.58 * light, .1), tone(.86 * light, .5), tone((1.04 if tip else .78) * light, .9 if tip else .4), tone(.4)]
    faces = []
    for i in range(SPRAYS * 2):
        a, b = 4 * i, 4 * ((i + 1) % (SPRAYS * 2))
        faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2), (a + 2, b + 2, b + 3, a + 3)]
    tree.surface(vertices, faces, colors, smooth=True, weather=False)


for k in range(TIERS):
    share = k / (TIERS - 1)
    tier(.36 + share * 1.0, .31 * (1 - share) ** .75 + .07, .1 - .03 * share, pick.uniform(0, tau))
tree.lathe([(.001, .06, tone(1)), (.36, .1, tone(1)), (.2, .66, tone(1)), (.27, .68, tone(1)), (.001, 1.52, tone(1))], (0, 0, 0), sides=7,
           part="BodyShadow")
tree.export()
