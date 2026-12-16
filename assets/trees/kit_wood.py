import random

import numpy
from kit import UP, Matrix, Vector, cos, pi, sin, sqrt, tau


# The wood of a tree grown by space colonisation (Runions, Lane and Prusinkiewicz, "Modeling Trees with a Space
# Colonization Algorithm", 2007): a trunk rises to `base`, leaning by `lean`, and every bud grows a step towards the
# points scattered through the crown that are nearer it than any other bud, until each point is reached. `crown` is an
# ellipsoid as a centre and radii, cut level at `floor`. Each step bends up by `rise`, or down by a negative one, as
# branches bend towards the light or under their own weight. Radii follow the pipe model, a parent's radius squared
# the sum of its children's, so the trunk is `girth` across at the foot. The same seed grows the same tree, so every
# look and the far version of a variant share one skeleton.
def colonise(seed, crown, floor, base, lean, girth, count=240, step=.2, reach=1.1, kill=.34, rise=.12):
    rand = random.Random(seed)
    centre, radii = Vector(crown[0]), Vector(crown[1])
    points = []
    while len(points) < count:
        p = Vector((rand.uniform(-1, 1), rand.uniform(-1, 1), rand.uniform(-1, 1)))
        at = centre + Vector((p.x * radii.x, p.y * radii.y, p.z * radii.z))
        if p.length <= 1 and at.z >= floor:
            points.append(tuple(at))
    rungs = max(2, round(base / step))
    nodes = [Vector((lean[0] * (k / rungs) ** 1.4, lean[1] * (k / rungs) ** 1.4, -.06 + (base + .06) * k / rungs)) for k in range(rungs + 1)]
    parents = [-1] + list(range(rungs))
    attract = numpy.array(points)
    for _ in range(120):
        at = numpy.array([tuple(n) for n in nodes])
        gaps = numpy.linalg.norm(attract[:, None, :] - at[None, :, :], axis=2)
        nearest = gaps.argmin(1)
        pulls = {}
        for target, n, gap in zip(attract, nearest, gaps[numpy.arange(len(attract)), nearest]):
            if gap < reach:
                pulls[n] = pulls.get(n, Vector()) + (Vector(target) - nodes[n]) / gap
        grown = 0
        for n in sorted(pulls):
            way = (pulls[n].normalized() + UP * rise).normalized()
            bud = nodes[n] + way * step
            if any(parents[k] == n and (nodes[k] - bud).length < step * .5 for k in range(len(nodes))):
                continue
            nodes.append(bud)
            parents.append(int(n))
            grown += 1
        if not grown:
            break
        fresh = numpy.array([tuple(n) for n in nodes[-grown:]])
        attract = attract[numpy.linalg.norm(attract[:, None, :] - fresh[None, :, :], axis=2).min(1) > kill]
        if not len(attract):
            break
    children = [[] for _ in nodes]
    for k, parent in enumerate(parents):
        if parent >= 0:
            children[parent].append(k)
    flow = [0.0] * len(nodes)
    for k in reversed(range(len(nodes))):
        flow[k] = sum(flow[c] ** 2 for c in children[k]) ** .5 if children[k] else 1
    scale = girth / flow[0]
    radii = [f * scale for f in flow]
    return nodes, parents, children, radii


# The wood as runs of nodes: from the foot each run follows its thickest child, and every other child starts a run of
# its own from the node it forks at. Each run is (points, radii, its tip node or None if it ends in a fork).
def runs(nodes, children, radii):
    found = []
    starts = [(0, None)]
    while starts:
        k, fork = starts.pop(0)
        path, sizes = ([nodes[fork]], [radii[k]]) if fork is not None else ([], [])
        while True:
            path.append(nodes[k])
            sizes.append(radii[k])
            if not children[k]:
                break
            ranked = sorted(children[k], key=lambda c: -radii[c])
            starts += [(c, k) for c in ranked[1:]]
            k = ranked[0]
        found.append((path, sizes))
    return found


# A run with every `every`th point kept, its ends always, and its tip closed to a point.
def thinned(path, sizes, every):
    keep = sorted(set(range(0, len(path), every)) | {len(path) - 1})
    return [path[k] for k in keep], [sizes[k] for k in keep[:-1]] + [0]


# The buds at the ends of the wood with the way each grew: where a crown's leaves or a bare tree's twigs come out.
def tips(nodes, parents, children):
    return [(nodes[k], (nodes[k] - nodes[parents[k]]).normalized()) for k in range(len(nodes)) if not children[k]]


# Draws the runs of wood: the trunk with its foot flared into roots, each limb with as many sides as its girth needs,
# and none thinner than `least`, whose ends the leaves or twigs stand for.
def wood(tree, found, light, least):
    for k, (path, sizes) in enumerate(found):
        if sizes[0] < least:
            continue
        points, radii = thinned(path, sizes, 2 if k == 0 and not light else 3)
        if k == 0:
            tree.limb(points, radii, sides=5 if light else 8, flare=.35, roots=0 if light else 3)
        else:
            tree.limb(points, radii, sides=3 if light or sizes[0] < .06 else 4 if sizes[0] < .1 else 5)


# The middle of the crown the buds make and how far it reaches each way.
def crown_of(buds):
    points = [at for at, _ in buds]
    low = Vector([min(p[k] for p in points) for k in range(3)])
    high = Vector([max(p[k] for p in points) for k in range(3)])
    return (low + high) / 2, (high - low) / 2


# The crown's buds gathered round `count` middles, each a clump of the crown reaching as far as its own buds spread,
# drawn in a little towards the middle of the crown.
def clumps(buds, count, crown):
    points = numpy.array([tuple(at) for at, _ in buds])
    middles = [points[points[:, 2].argmax()]]
    while len(middles) < count:
        middles.append(points[numpy.linalg.norm(points[:, None] - numpy.array(middles)[None], axis=2).min(1).argmax()])
    middles = numpy.array(middles)
    for _ in range(8):
        near = numpy.linalg.norm(points[:, None] - middles[None], axis=2).argmin(1)
        middles = numpy.array([points[near == k].mean(0) for k in range(count)])
    centre = numpy.array(tuple(crown[0]))
    for k in range(count):
        member = points[near == k]
        spread = numpy.maximum(member.std(0) * 1.5, .3)
        yield Vector(tuple(middles[k] + (centre - middles[k]) * .15)), Vector(tuple(spread))


# Sprays of `leaf` laid over a clump of the crown, the lobe of leaves at `centre` reaching `radii`: as many as cover it
# `cover` times over, spread evenly over all but its underside, each facing out of the clump and turned its own way,
# so the clump reads as a dome of leaves with a ragged edge. `keep` is the share in leaf, `hue` gives each its tint.
def clump_cards(tree, centre, radii, leaf, size, cover, keep, hue):
    rand = tree.random
    area = 4 * pi * (radii.x * radii.y * radii.z) ** (2 / 3)
    count = max(5, round(cover * area / (size * size)))
    turn = rand.random() * tau
    for k in range(count):
        lift = 1 - 1.7 * (k + .5) / count
        ring = sqrt(max(0, 1 - lift * lift))
        angle = turn + k * 2.39996
        out = Vector((cos(angle) * ring, sin(angle) * ring, lift))
        if rand.random() > keep:
            continue
        normal = Vector((out.x / radii.x, out.y / radii.y, out.z / radii.z)).normalized()
        at = centre + Vector((out.x * radii.x, out.y * radii.y, out.z * radii.z)) * rand.uniform(.95, 1.12)
        up = UP - normal * normal.dot(UP)
        axis = (up.normalized() if up.length > .2 else normal.orthogonal().normalized())
        axis = (Matrix.Rotation(rand.uniform(-.7, .7), 3, normal) @ axis).normalized()
        face = (normal + Vector((rand.uniform(-.25, .25), rand.uniform(-.25, .25), rand.uniform(0, .3)))).normalized()
        length = size * rand.uniform(.85, 1.15)
        tree.card(at - axis * length * .5, axis, face, length, length, leaf, rand.uniform(-.06, .06), hue())
