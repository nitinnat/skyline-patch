from kit import Plot, Vector, cos, sin, tau

# A small ornamental garden tree, deciduous, like the woods' broadleaves: a `Trunk` that forks into three limbs, a
# billowing `Crown` of leafy lobes over them with a lighter `Tuft` of new growth on its upper side, and the `Bare` twigs
# that finish its winter outline. Wood is light and shade for the bark colour, leaves for the season's crown colours.
# The crown and tuft cast their shadows from plain lobes.
tree = Plot(452)
pick = tree.random
top = Vector((.05, 1.3, .02))
tree.limb([(0, -.04, 0), (.02, .45, 0), (.05, .95, .01), top], [.15, .11, .085, .06], sides=6, part="Trunk")

limbs = []
for k in range(3):
    a = tau * k / 3 + .5 + pick.uniform(-.2, .2)
    out = Vector((cos(a), 0, sin(a)))
    start = Vector((.03, .95 + .12 * k, .01))
    path = [start, start + out * .25 + Vector((0, .3, 0)), start + out * .5 + Vector((0, .5, 0))]
    tree.limb(path, [.06, .04, .022], sides=4, part="Trunk")
    limbs.append((out, path[-1]))

crown = [((0, 1.65, 0), (.62, .5, .62))]
for out, end in limbs:
    crown.append((end + out * .08 + Vector((0, .12, 0)), (.48, .42, .48)))
tree.mass(crown, sides=7, rings=4, leaves=34, length=.2, width=.12, part="Crown")

tufts = []
for k in range(3):
    a = tau * k / 3 + 1.1
    tufts.append(((cos(a) * .42 + .05, 1.92 + .05 * k, sin(a) * .42 - .03), (.34, .28, .34)))
tree.mass(tufts, sides=6, rings=3, leaves=26, length=.18, width=.11, part="Tuft")

for out, end in limbs:
    side = out.cross(Vector((0, 1, 0)))
    for turn in (-1, 1):
        aim = (out * .6 + side * turn * .55 + Vector((0, .75, 0))).normalized()
        reach = pick.uniform(.38, .5)
        second = [end, end + aim * reach * .55 + Vector((0, .04, 0)), end + aim * reach]
        tree.limb(second, [.02, .013, 0], sides=3, part="Bare")
        for lean in (-1, 1):
            twig = (aim + side * lean * .5 + Vector((0, .3, 0))).normalized()
            tree.limb([second[1], second[1] + twig * pick.uniform(.16, .24)], [.009, 0], sides=3, part="Bare")
            tree.limb([second[2], second[2] + (twig + aim).normalized() * pick.uniform(.12, .18)], [.006, 0], sides=3, part="Bare")
    tree.limb([end, end + (out * .4 + Vector((0, 1, 0))).normalized() * .4], [.018, 0], sides=3, part="Bare")
leader = [top, top + Vector((.01, .25, -.015)), top + Vector((.02, .5, -.03))]
tree.limb(leader, [.04, .025, 0], sides=4, part="Bare")
for k in range(3):
    a = tau * k / 3 + .9
    aim = Vector((cos(a) * .7, 1, sin(a) * .7)).normalized()
    tree.limb([leader[1], leader[1] + aim * pick.uniform(.22, .3)], [.012, 0], sides=3, part="Bare")
tree.mass(crown, sides=5, rings=2, lumps=0, tufts=0, part="CrownShadow")
tree.mass(tufts, sides=5, rings=2, lumps=0, tufts=0, part="TuftShadow")
tree.export()
