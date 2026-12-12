import random

from kit import UP, Vector, along, bough, direction, heading_at, sin, tau


# A trunk's radius `share` of the way up: broad at the foot, slim above its first limbs and gone at the top.
def thickness(girth, share):
    return girth * (.25 + .75 * (1 - share) ** 2.2) * (1 - share) ** .25


# The wood of a tree as paths with a radius at each point: a trunk rising into a leader, limbs off it, two side
# branches a limb and twigs at every end. The same seed grows the same tree, so each look and the far version of a
# variant share one skeleton.
def grow(seed, top, lean, girth, limbs, spread, lift=(.3, .95), first=.36, last=.82, twigs=2):
    rand = random.Random(seed)
    steps = 7
    wobble = rand.random() * tau
    trunk = []
    for k in range(steps + 1):
        share = k / steps
        sway = .05 * top / 3 * sin(wobble + share * 5) * share
        trunk.append(Vector((lean[0] * share ** 1.4 + sway, lean[1] * share ** 1.4 - sway * .6, -.06 + (top + .06) * share)))
    radii = [thickness(girth, k / steps) for k in range(steps + 1)]
    radii[-1] = 0
    wood = {"trunk": (trunk, radii), "limbs": [], "seconds": [], "twigs": []}
    turn = rand.random() * tau

    def twig(start, heading, size=1):
        for _ in range(twigs):
            aim = (heading + Vector((rand.uniform(-1, 1), rand.uniform(-1, 1), rand.uniform(-.2, .9))) * .8).normalized()
            wood["twigs"].append((bough(start, aim, size * rand.uniform(.24, .4), 1), [.017 * size, 0]))

    for i in range(limbs):
        share = first + (last - first) * i / max(limbs - 1, 1)
        turn += 2.4 + rand.uniform(-.35, .35)
        rise = lift[0] + (lift[1] - lift[0]) * i / max(limbs - 1, 1) + rand.uniform(-.1, .1)
        length = spread * (1.05 - .45 * i / max(limbs - 1, 1)) * rand.uniform(.88, 1.12)
        path = bough(along(trunk, share), direction(turn, rise), length, 3, UP, .32)
        thick = thickness(girth, share) * .7
        wood["limbs"].append((path, [thick, thick * .7, thick * .42, 0]))
        for at, side in ((.45, 1), (.78, -1)):
            aim = direction(turn + side * rand.uniform(.75, 1.2), rise + rand.uniform(.05, .35))
            second = bough(along(path, at), aim, length * rand.uniform(.42, .58), 2, UP, .3)
            wood["seconds"].append((second, [thick * .4, thick * .26, 0]))
            twig(second[-1] - heading_at(second, .9) * .05, heading_at(second, .9))
        twig(path[-1] - heading_at(path, .9) * .06, heading_at(path, .9))
    twig(trunk[-2], UP)
    return wood


# A path with only its first, middle and last points, for the far version.
def coarse(path, radii):
    keep = [0, len(path) // 2, len(path) - 1]
    return [path[k] for k in keep], [radii[k] for k in keep]
