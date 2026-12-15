from math import cos, pi, sin, tau
from random import Random

from mathutils import Vector

from crops.shapes import (GOLDEN, LANCE, OVAL, ORIGIN, ROUND, SPOON, UP, blossom, calyx, clamp, fan, frame,
                          heading, leaf, mix, orb, palette, pod, rgb, stake, stalk, star, sweep, tie, trumpet, wash)

STEM = palette("3f6a2c", "8fb055")
DRY = palette("6e5236", "c9a66e")
WITHERED = palette("5d5a2e", "a99c55")
SEPAL = palette("2f5e25", "79a845")


def arc(base, direction, length, droop, steps):
    forward, _, pitch = frame(direction)
    points, point = [Vector(base)], Vector(base)
    for i in range(steps):
        bend = pitch - droop * ((i + .5) / steps) ** 1.4
        point = point + (cos(bend) * forward + sin(bend) * UP) * (length / steps)
        points.append(point)
    return points


def compound(crop, base, direction, length, colours, pairs=3, leaflet=.42, width=.5, shape=OVAL, teeth=.06,
             droop=.9, spread=1.0, rows=5, cols=2, stem=STEM, rachis=.006, tint=0., seed=0., terminal=1., ruffle=.05):
    spine = arc(base, direction, length, droop, pairs + 1)
    stalk(crop, spine, rachis, rachis * .45, stem, sides=4, steps=1)
    rng = Random(seed)
    for k in range(1, pairs + 1):
        here, after = spine[k], spine[k + 1]
        along = (after - here).normalized()
        forward, side, _ = frame(along)
        size = length * leaflet * (.62 + .38 * k / pairs)
        for flank in (-1, 1):
            out = (along * cos(spread) + side * (flank * sin(spread)) + UP * .25).normalized()
            leaf(crop, here, out, size, size * width, colours, shape, rows=rows, cols=cols, droop=.7, cup=.3,
                 teeth=teeth, ruffle=ruffle, twist=flank * .25, tint=tint + rng.uniform(-.06, .06), seed=seed + k * 2 + flank)
    if not terminal:
        return spine
    tip = spine[-1]
    size = length * leaflet * 1.1 * terminal
    leaf(crop, tip, (spine[-1] - spine[-2]).normalized(), size, size * width, colours, shape, rows=rows,
         cols=cols, droop=.6, cup=.3, teeth=teeth, tint=tint, seed=seed)
    return spine


TOMATO_LEAF = palette("21461a", "78a845")
TOMATO_STEM = palette("4c7a32", "a5c06a")
RIPE = palette("9c140e", "f24a2a")
TURNING = palette("c2501a", "f5a43c")
GREEN_FRUIT = palette("4f8a2f", "b4d670")
FLOWER = palette("e0a81c", "ffe169")


# One vine tied to a stake by default. `leaders` above one makes a bush of stems leaning out of the crown, `nodes` is
# how many leaves the plant carries, `pairs` and `leaf_size` shape each leaf, `girth` thickens the stems and `reach`
# is how far a truss stands off its stem. `ripe` and `turning` colour the ripe and ripening fruit.
def tomato(radius, height=1., ribs=0, rib=0., dimple=.12, taper=0., per_truss=6, trusses=3, size=1.67, hang=1.,
           leaders=1, nodes=11, pairs=3, leaf_size=1., girth=1., reach=.22, ripe=RIPE, turning=TURNING):
    small = radius < .052

    def fruit(crop, centre, ripeness, scale, seed):
        colours = mix(ripe[0], GREEN_FRUIT[0], 1 - ripeness), mix(ripe[1], GREEN_FRUIT[1], 1 - ripeness)
        if .25 < ripeness < .75:
            colours = turning
        r = radius * scale
        orb(crop.gloss, centre, r, colours, height, sides=10 if ribs else 6 if small else 8,
            rings=6 if ribs else 4 if small else 5, ribs=ribs, rib=rib, dimple=dimple, taper=taper)
        calyx(crop, centre + UP * (r * height * (1 - dimple * .6)), UP, r * .75, SEPAL, count=4 if small else 5,
              droop=.35, seed=seed)

    def truss(crop, node, angle, ripe, seed, flowers=False):
        rng = Random(seed)
        out = heading(angle, .1)
        knee = node + out * (reach + radius) + UP * .04
        stalk(crop, [node, node + out * .03 + UP * .03, knee], .007, .005, TOMATO_STEM, sides=4, steps=1)
        count = 4 if flowers else per_truss
        step = .035 if flowers else radius * 1.5
        chain = [knee]
        for i in range(count):
            wobble = heading(angle + pi / 2, 0) * (step * .55 * (1 if i % 2 else -1))
            chain.append(chain[-1] + heading(angle + .15 * i, -hang) * step + wobble * (i > 0))
        stalk(crop, chain, .005, .003, TOMATO_STEM, sides=4, steps=1)
        for i, point in enumerate(chain[1:]):
            if flowers:
                star(crop, point - UP * .015, heading(angle + 2 * i, -1.1), .03, FLOWER, FLOWER, seed=seed + i)
                continue
            order = i / max(count - 1, 1)
            here = ripe * (1 if order < .7 else .5)
            r = radius * (1 - .15 * order * rng.random())
            fruit(crop, point - UP * (r * height * 1.1), here, 1 - .15 * order * rng.random(), seed + i)

    def vine(crop, stage, fruiting, scale):
        rng = Random(7)
        top = size * scale
        post = stake(crop, top * (1.04 if leaders == 1 else .8))
        spines = []
        for j in range(leaders):
            out = heading(j * tau / leaders + .9, 0) * (0 if leaders == 1 else .42)
            tall = top * (1 if leaders == 1 else .62 - .05 * j)
            sway = [Vector((.015 * sin(k * 1.7 + j), .012 * cos(k * 1.3 + j), tall * k / 6)) + out * tall * (k / 6) ** .8
                    for k in range(7)]
            spines.append(stalk(crop, sway, (.02 * scale + .008) * girth, .007 * girth, TOMATO_STEM, sides=6, steps=2))
            if leaders > 1:
                compound(crop, spines[j][-1], heading(j * tau / leaders + .9, .9), top * .34, TOMATO_LEAF, pairs=1,
                         leaflet=.6, width=.62, droop=1.1, rows=4, cols=1, teeth=.2, tint=.15, seed=j)
        for z in (.3, .62, .9) if leaders == 1 else (.3,):
            at = spines[0][int(z * (len(spines[0]) - 1))]
            tie(crop, at, post + UP * at.z)
        count = nodes if fruiting or stage == "growing" else nodes + 2
        for k in range(count):
            spine = spines[k % leaders]
            t = (k // leaders + .6) / ((count - 1) // leaders + 1)
            at = spine[int(t * (len(spine) - 1))]
            angle = k * 2.4 + rng.uniform(-.3, .3)
            length = (top * (.34 - (.16 if leaders == 1 else .05) * t) + .09) * leaf_size
            compound(crop, at, heading(angle, .7 - .4 * t), length, TOMATO_LEAF, pairs=pairs,
                     leaflet=.44 * (3 / pairs) ** .5, width=.62, droop=1.3, spread=1.15, rows=4, cols=1, teeth=.2,
                     tint=.1 * t + rng.uniform(-.1, .1), seed=k * 5)
        if stage == "blooming" or fruiting:
            for k in range(trusses):
                spine = spines[k % leaders]
                t = .28 + (.45 if leaders == 1 else .25) * (k // leaders) / max((trusses - 1) // leaders, 1)
                at = spine[int(t * (len(spine) - 1))]
                angle = (k * tau / trusses + .5 if leaders == 1
                         else (k % leaders) * tau / leaders + .9 + .9 * (k // leaders) - .45)
                truss(crop, at, angle, 1. if stage == "blooming" and fruiting else 0., k * 11 + 3,
                      flowers=not fruiting)
            truss(crop, spines[0][int(.88 * (len(spines[0]) - 1))], 5.1, 0, 99, flowers=True)

    def seedling(crop):
        stalk(crop, [ORIGIN, (.004, 0, .05), (0, .003, .1)], .005, .0035, TOMATO_STEM, sides=5)
        top = Vector((0, .003, .1))
        for angle in (.3, .3 + pi):
            leaf(crop, top, heading(angle, .2), .085, .03, palette("4f8a33", "a9cd68"), LANCE, rows=4, cols=1,
                 droop=.5, cup=.25)
        for k, angle in enumerate((1.9, 4.6)):
            compound(crop, top + UP * (.01 + .015 * k), heading(angle, .8), .12, TOMATO_LEAF, pairs=1, leaflet=.55,
                     width=.6, droop=.9, rachis=.004, seed=k)
        leaf(crop, top + UP * .03, heading(3.2, 1.2), .05, .03, TOMATO_LEAF, OVAL, rows=3, cols=1, teeth=.15)

    def dormant(crop):
        top = size * .72
        post = stake(crop, size * 1.04 * .8)
        sway = [Vector((.03 * sin(k * 1.1) + .01 * k, .01 * k, top * k / 5 * (1 - .02 * k))) for k in range(6)]
        spine = stalk(crop, sway, .018, .006, palette("5a4a2c", "a08a58"), sides=6, steps=3)
        for z in (.3, .62):
            tie(crop, Vector((sway[0].x, sway[0].y, top * z)), post + UP * top * z)
        for k in range(10):
            t = (k + 1) / 11
            at = spine[int(t * (len(spine) - 1))]
            colours = DRY if k % 3 else WITHERED
            compound(crop, at, heading(k * 2.4, .2), top * (.32 - .12 * t) + .06, colours, pairs=2, droop=2.2,
                     width=.42, stem=palette("6a5434", "b09464"), seed=k * 3)
        for k, z in enumerate((.42, .7)):
            at = spine[int(z * (len(spine) - 1))]
            end = at + heading(k * 2.4 + 1.2, -.6) * .14
            stalk(crop, [at, end], .005, .003, palette("6a5434", "b09464"), sides=4, steps=1)
            fruit(crop, end - UP * radius * height * 1.05, 1. if k else .55, .85, k)

    def build(crop, stage, fruiting):
        if stage == "seedling":
            return seedling(crop)
        if stage == "dormant":
            return dormant(crop)
        vine(crop, stage, fruiting, .8 if stage == "growing" else 1.)

    return build


def rosette(crop, count, length, width, colours, shape=SPOON, petiole=.25, stem=STEM, lift=(1.25, .3),
            droop=(.4, 1.2), cup=.35, ruffle=0., teeth=0., rows=6, cols=2, rib=None, spread=.03, tint=(.16, -.06),
            stalk_width=.012, twist=0., vein=.28, seed=0, start=0, stems=None, ribs=None, frill=0.):
    rng = Random(seed)
    for i in range(start, count):
        if stems:
            stem = stems[i % len(stems)]
            rib = ribs[i % len(ribs)]
        t = i / max(count - 1, 1)
        angle = i * GOLDEN + rng.uniform(-.25, .25)
        size = length * (.4 + .6 * t ** .6) * rng.uniform(.9, 1.08)
        pitch = lift[0] + (lift[1] - lift[0]) * t + rng.uniform(-.1, .1)
        direction = heading(angle, pitch)
        base = heading(angle, 0) * spread * t + UP * .01
        if petiole:
            end = base + direction * size * petiole
            girth = stalk_width * min(1, length / .35)
            stalk(crop, [base, base.lerp(end, .5) + UP * size * .03, end], girth * (.6 + .4 * t), girth * .6, stem,
                  sides=5, steps=1)
            base = end
        leaf(crop, base, direction, size * (1 - petiole), width * (.45 + .55 * t ** .6) * rng.uniform(.9, 1.1),
             colours, shape, rows=rows, cols=cols, droop=droop[0] + (droop[1] - droop[0]) * t,
             cup=cup * (1.4 - .6 * t), ruffle=ruffle, teeth=teeth, twist=twist * rng.uniform(-1, 1), vein=vein,
             tint=tint[0] + (tint[1] - tint[0]) * t + rng.uniform(-.05, .05), seed=seed + i, rib=rib, frill=frill)


def shoulder(crop, radius, colours, height=1., rise=.45, taper=0., paint=None, sides=10):
    return orb(crop.gloss, UP * (radius * height * (2 * rise - 1)), radius, colours, height, sides=sides, rings=6,
               taper=taper, paint=paint)


def cotyledons(crop, height, size, colours=palette("4f8a33", "a9cd68"), shape=LANCE, stem=STEM, width=.32):
    top = Vector((0, .002, height))
    stalk(crop, [ORIGIN, (.003, 0, height * .5), top], .003, .0022, stem, sides=5)
    for angle in (.4, .4 + pi):
        leaf(crop, top, heading(angle, .25), size, size * width, colours, shape, rows=4, cols=1, droop=.5, cup=.25)
    return top


def sprout(crop, height, size, colours, shape=OVAL, width=.6, teeth=0., pair=2, cotyledon=LANCE, cot_width=.32):
    top = cotyledons(crop, height, size * .8, shape=cotyledon, width=cot_width)
    for j in range(pair):
        leaf(crop, top + UP * .004, heading(1.95 + j * tau / pair, 1.0), size, size * width, colours, shape, rows=4,
             cols=1, droop=.5, cup=.4, teeth=teeth, tint=.1, seed=j)
    return top


def herb(crop, stems, height, colours, length, width, shape=OVAL, nodes=5, stem=STEM, reach=.3, lean=.55,
         cup=.35, droop=.6, teeth=0., rows=4, cols=1, pair=2, tip=None, rib=None, stem_width=None, seed=0,
         ruffle=0., vein=.28):
    stem_width = stem_width or .004 + height * .012
    rng = Random(seed)
    tips = []
    for i in range(stems):
        t = i / max(stems - 1, 1)
        angle = i * GOLDEN + rng.uniform(-.2, .2)
        h = height * rng.uniform(.75, 1.05) * (1 - .25 * t)
        out = heading(angle, 0)
        bow = lean * (.4 + .6 * t)
        points = [ORIGIN + out * .01, out * reach * h * bow * .35 + UP * h * .45,
                  out * reach * h * bow + UP * h * .82, out * reach * h * bow * 1.25 + UP * h]
        path = stalk(crop, points, stem_width, stem_width * .4, stem, sides=4, steps=2)
        for k in range(nodes):
            u = (k + 1) / (nodes + .5)
            at = path[int(u * (len(path) - 1))]
            size = length * (1.05 - .55 * u ** 1.3)
            for j in range(pair):
                spin = angle + (k % 2) * pi / pair + j * tau / pair + rng.uniform(-.2, .2)
                leaf(crop, at, heading(spin, .55 - .2 * u), size, size * width, colours, shape, rows=rows,
                     cols=cols, droop=droop, cup=cup, teeth=teeth, ruffle=ruffle, vein=vein,
                     tint=.12 * u + rng.uniform(-.07, .07), seed=seed + i * 9 + k * 2 + j, rib=rib)
        tips.append((path[-1], (path[-1] - path[-3]).normalized()))
        if tip:
            leaf(crop, path[-1], heading(angle, 1.2), length * .4, length * .4 * width, colours, shape, rows=3,
                 cols=1, droop=.3, cup=.5, tint=.18)
    return tips


def frond(crop, base, direction, length, colours, pairs=5, width=.32, teeth=.6, shape=LANCE, droop=1.,
          stem=STEM, rachis=.006, rows=4, spread=.95, tint=0., seed=0, rib=None):
    spine = arc(base, direction, length, droop, pairs + 1)
    stalk(crop, spine, rachis, rachis * .4, stem, sides=3, steps=1)
    for k in range(1, pairs + 1):
        here, after = spine[k], spine[k + 1]
        along = (after - here).normalized()
        _, side, _ = frame(along)
        size = length * .42 * (1.15 - .5 * k / pairs)
        for flank in (-1, 1):
            out = (along * cos(spread) + side * (flank * sin(spread)) + UP * .2).normalized()
            leaf(crop, here, out, size, size * width, colours, shape, rows=rows, cols=1, droop=.5, cup=.15,
                 teeth=teeth, tint=tint + .05 * flank, seed=seed + k * 2 + flank, rib=rib)
    leaf(crop, spine[-1], (spine[-1] - spine[-2]).normalized(), length * .3, length * .3 * width, colours, shape,
         rows=rows, cols=1, droop=.4, cup=.15, teeth=teeth, tint=tint + .1)
    return spine


def frondy(crop, count, length, colours, lift=(1.35, .55), seed=0, **style):
    rng = Random(seed)
    for i in range(count):
        t = i / max(count - 1, 1)
        angle = i * GOLDEN + rng.uniform(-.2, .2)
        frond(crop, heading(angle, 0) * .01 + UP * .01, heading(angle, lift[0] + (lift[1] - lift[0]) * t),
              length * (.6 + .4 * t ** .5) * rng.uniform(.9, 1.1), colours, tint=.1 - .14 * t, seed=seed + i * 7,
              **style)


BEAN_LEAF = palette("2c5a26", "8ab94e")
POD = palette("5c9a2e", "c8e67a")
DRY_POD = palette("8a6a3c", "d8bd82")
BAMBOO = palette("8a7448", "d9c690")


def trifoliate(crop, at, direction, size, colours, seed=0, droop=.9, rows=5, cols=2):
    return compound(crop, at, direction, size, colours, pairs=1, leaflet=.62, width=.78, shape=OVAL, teeth=0,
                    droop=droop, spread=1.25, rows=rows, cols=cols, ruffle=.04, seed=seed)


def pea_flower(crop, at, facing, size, colours, seed=0):
    blossom(crop, at, facing, size, colours, palette("cfd9a8", "eef2cf"), count=3, cup=1.1, seed=seed,
            heart_detail=(5, 2))


def legume(climb, height, flower, pod_length, pod_width, bumps=0, paired=False, seed=0):
    def leaves(crop, at, angle, size, colours, k):
        if paired:
            spine = compound(crop, at, heading(angle, .45), size, colours, pairs=2, leaflet=.55, width=.7,
                             shape=OVAL, teeth=0, droop=.8, spread=1.1, rows=3, cols=1, seed=k, terminal=0)
            if k % 2:
                tendril_from(crop, spine[-1], angle, size * .25)
        else:
            trifoliate(crop, at, heading(angle, .45), size, colours, seed=k, rows=4 if climb else 5,
                       cols=1 if climb else 2)

    def hang(crop, at, angle, ripe, dry=False, n=2):
        colours = DRY_POD if dry else (POD if ripe else palette("6aa83c", "bfe07a"))
        for j in range(n):
            spin = angle + (j - (n - 1) / 2) * .5
            start = at + heading(spin, -.1) * .09
            length = pod_length * (1 if ripe else .6) * (1 - .1 * j)
            pod(crop.gloss, start, heading(spin, -1.25), length, pod_width * (1 if ripe else .75), colours,
                bend=.12, flat=.62 if not bumps else .85, bumps=bumps, steps=5)

    def build(crop, stage, fruiting):
        rng = Random(seed)
        if stage == "seedling":
            top = cotyledons(crop, .09, .045, palette("6a9a3a", "c4dc7a"), ROUND, width=.75)
            stalk(crop, [top, top + UP * .04], .0025, .002, STEM, sides=4, steps=1)
            for angle in (1.95, 1.95 + pi):
                leaf(crop, top + UP * .04, heading(angle, .6), .08, .065, BEAN_LEAF, OVAL, rows=5, cols=2, droop=.6,
                     cup=.35)
            return
        dormant = stage == "dormant"
        colours = WITHERED if dormant else BEAN_LEAF
        stem = palette("6a5434", "b09464") if dormant else STEM
        top = height * (.8 if stage == "growing" else 1) * (.92 if dormant else 1)
        if climb:
            support(crop, climb, height * 1.05)
            turns = 2.6 if climb == "pole" else 1.6
            points = []
            for k in range(9):
                u = k / 8
                r = .05 if climb == "pole" else .1 + .03 * sin(u * 9)
                a = u * turns * tau + seed
                points.append(Vector((r * cos(a) + (.0 if climb == "pole" else 0), r * sin(a), top * u)))
            vines = [stalk(crop, points, .012, .006, stem, sides=5, steps=2)]
            for turn in (2.1, 4.2):
                vines.append(stalk(crop, [Vector((p.x * cos(turn) - p.y * sin(turn), p.x * sin(turn) + p.y * cos(turn),
                                                  p.z * .9)) for p in points], .01, .005, stem, sides=5, steps=2))
        else:
            vines = []
            for i in range(6):
                angle = i * GOLDEN
                h = top * rng.uniform(.65, .9)
                out = heading(angle, 0)
                vines.append(stalk(crop, [ORIGIN, out * .04 + UP * h * .4, out * .12 + UP * h * .8, out * .16 + UP * h],
                                   .011, .006, stem, sides=4, steps=2))
        pods = []
        for v, path in enumerate(vines):
            nodes = 8 if climb else 3
            for k in range(nodes):
                u = (k + 1) / (nodes + .3)
                at = path[int(u * (len(path) - 1))]
                angle = k * 2.4 + v * 1.3
                size = (.34 if not paired else .3) * (1.05 - .3 * u) * (1 if stage != "growing" else .85)
                if dormant and rng.random() < .35:
                    continue
                leaves(crop, at, angle, size * (.8 if dormant else 1), colours, k + v * 11)
                pods.append((at, angle + 1.2))
        if dormant:
            for at, angle in pods[::3]:
                hang(crop, at, angle, True, dry=True)
            return
        if stage == "blooming" or fruiting:
            for i, (at, angle) in enumerate(pods[1::2]):
                if fruiting and i % 4 != 3:
                    hang(crop, at, angle, stage == "blooming", n=2 if climb else 3)
                else:
                    for j in range(2):
                        pea_flower(crop, at + heading(angle + j, -.2) * .04, heading(angle + j, .2),
                                   .03, flower, seed=i + j)

    return build


def tendril_from(crop, at, angle, size, colours=STEM):
    out = heading(angle, .3)
    side = heading(angle + pi / 2, 0)
    path = [at]
    for i in range(1, 6):
        u = i / 5
        a = u * 3.5 * pi
        r = size * (.5 - .3 * u)
        path.append(at + out * size * u * .9 + side * (r * sin(a)) + UP * (r * (1 - cos(a))))
    sweep(crop, path, [.004 * (1 - .6 * i / 5) for i in range(6)], colours, sides=3)


def support(crop, kind, height):
    if kind == "pole":
        sweep(crop, [(0, 0, -.02), (0, 0, height)], [.022, .018], BAMBOO, sides=6)
        for k in range(6):
            z = height * (.15 + .14 * k)
            sweep(crop, [Vector((.024 * cos(a), .024 * sin(a), z)) for a in (tau * i / 8 for i in range(9))],
                  [.003] * 9, BAMBOO, sides=3, cap=False)
    else:
        feet = [Vector((.2 * cos(a), .2 * sin(a), -.02)) for a in (.5, .5 + tau / 3, .5 + 2 * tau / 3)]
        apex = Vector((0, 0, height))
        for foot in feet:
            sweep(crop, [foot, apex + (apex - foot) * .06], [.014, .01], BAMBOO, sides=5)
        for z in (.35, .7):
            ring = [f.lerp(apex, z) for f in feet]
            sweep(crop, [*ring, ring[0]], [.004] * 4, palette("b8a070", "efe0b0"), sides=3, cap=False)


def harvested(crop, colours, stump=palette("b9c48a", "eef0c8"), regrow=7, size=.16, seed=0, **style):
    sweep(crop, [(0, 0, -.01), (0, 0, .04), (0, 0, .05)], [.035, .032, 0], stump, sides=8)
    rosette(crop, regrow, size, size * .7, colours, lift=(1.3, .7), droop=(.3, .7), spread=.0, seed=seed, **style)
    rng = Random(seed + 1)
    for i in range(3):
        angle = i * 2.2 + rng.uniform(-.3, .3)
        leaf(crop, heading(angle, 0) * .03 + UP * .01, heading(angle, .7), size * 1.1, size * .65,
             palette("7f7a34", "d6c874"), SPOON, rows=7, cols=2, droop=1.6, cup=.8, ruffle=.25, twist=.6, seed=i)


SQUASH_LEAF = palette("21491d", "76a845")
SILVER = rgb("c4d2b2")
SQUASH_STEM = palette("4f7a32", "a8c86e")
BLOSSOM = palette("e07a10", "ffd83c")
WILT = palette("6b6a3a", "c2b878")
MILDEW = palette("8a9a7a", "dfe6d2")


def squash_leaf(crop, at, angle, size, colours=SQUASH_LEAF, rise=1.0, pitch=.3, reach=.55, seed=0, stem=SQUASH_STEM,
                droop=0.):
    direction = heading(angle, rise)
    end = at + direction * size * reach
    stalk(crop, [at, at.lerp(end, .5) + UP * size * .08, end], size * .045, size * .03, stem, sides=5, steps=1)
    fan(crop, end, heading(angle, pitch - droop), size, colours, lobes=5, depth=.28, spread=2.55, rings=4,
        per_lobe=5, dome=.14 + droop * .3, wave=.07, mottle=SILVER if colours is SQUASH_LEAF else None, seed=seed)
    return end


def squash_flower(crop, at, facing, size):
    trumpet(crop, at, facing, size, BLOSSOM, sides=10, lobes=5)
    calyx(crop, at + facing * size * .05, facing, size * .3, SEPAL, droop=-.2)


def squash_seedling(crop):
    top = cotyledons(crop, .08, .07, palette("5f9a3c", "b8d872"), OVAL, SQUASH_STEM, width=.55)
    stalk(crop, [top, top + heading(1.9, 1.1) * .03], .003, .0025, SQUASH_STEM, sides=4, steps=1)
    fan(crop, top + heading(1.9, 1.1) * .03, heading(1.9, .35), .045, SQUASH_LEAF, lobes=5, depth=.25, spread=2.5,
        rings=2, per_lobe=3, dome=.1)


def zucchini_skin(colours, stripes=9):
    def paint(u, v, p):
        fleck = max(0, sin(v * tau * stripes + 3 * sin(u * 20))) ** 3 * .3 + max(0, sin(97 * p.x + 61 * p.y + 83 * p.z)) ** 8 * .3
        return wash(mix(*colours, clamp(.12 + fleck + .15 * sin(pi * u))), p, .04)
    return paint


def gourd(crop, start, direction, length, radius, colours, sides=9, bend=0., profile=(.55, .85, .97, 1, 1, .97, .9, .7),
          paint=None):
    forward, side, pitch = frame(direction)
    normal = -sin(pitch) * forward + cos(pitch) * UP
    count = len(profile) + 1
    path = [start + direction * (length * k / count) + normal * (bend * length * sin(pi * k / count))
            for k in range(count + 1)]
    sweep(crop.gloss, path, [0, *[radius * r for r in profile], 0], colours, sides, paint=paint)
    return path
