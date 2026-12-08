import sys
from math import pi, tau
from pathlib import Path

from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _sculpt.geometry import GOLDEN, ORIGIN, SEASONS, UP, direction, export_forms, gray, point_on, tangent_on


def limb(start, heading, length, rise, steps=4):
    return [start + heading * (length * t) + UP * (rise * length * t * t) for t in (i / steps for i in range(steps + 1))]


def sphere_point(k, count, spin, top=1, bottom=-.75):
    z = top - (top - bottom) * (k + .5) / count
    ring = max(0, 1 - z * z) ** .5
    flat = direction(k * GOLDEN + spin)
    return Vector((ring * flat.x, ring * flat.y, z))


def clump(s, centre, radius):
    bias = s.outward(centre).normalized()
    for k in range(12):
        out = sphere_point(k, 12, centre.x * 7)
        keep, tone, twist = s.keep(), s.leaf_tone(), s.jitter(.8)
        if keep:
            forward = (out + UP * .35).normalized()
            s.card(centre + out * (radius * .2) - forward * radius * .15, forward, UP + out * .5, radius * 1.15,
                   radius * .86, "spray", segs=(2, 2), fold=.25, curl=.45, twist=twist,
                   tone=tuple(c * (.82 + .18 * (out.z + 1) / 2) for c in tone), light=out * .6 + bias * .4, bend=.65)
    for k in range(6):
        out = sphere_point(k, 6, centre.y * 5 + 1, .5, -.6)
        keep, tone = s.keep(), s.leaf_tone()
        if keep:
            forward = (out + direction(k * 2.1) * .3).normalized()
            s.card(centre + out * (radius * .7), forward, UP + out * .4, radius * .5, radius * .32, "serrate",
                   segs=(2, 2), fold=.35, curl=.5, tone=tone, light=out * .6 + bias * .4, bend=.6)


def build(s):
    s.crown = Vector((0, 0, .68)), Vector((.52, .52, .36))
    s.shade = .5
    fork = Vector((.02, -.01, .4))
    trunk = [ORIGIN, Vector((.012, 0, .1)), Vector((-.008, .004, .2)), Vector((.004, -.006, .3)), fork]
    s.tube(trunk, [.07, .052, .046, .042, .038], sides=10, cell="bark", palette=(.72, 1), cap=False, wobble=.04)
    for k in range(5):
        a = k * tau / 5 + .5
        root = [direction(a) * .02 + UP * .07, direction(a) * .075 + UP * .015, direction(a) * .11]
        s.tube(root, [.03, .02, .01], sides=5, cell="bark", palette=(.65, .9))
    clumps = [(Vector((0, .01, .9)), .2)]
    for k in range(4):
        a = k * tau / 4 + .3 + s.jitter(.2)
        main = limb(fork, direction(a, .62 + s.jitter(.15)), .36 + s.jitter(.03), .55)
        s.tube(main, [.032, .025, .019, .015, .011], sides=6, cell="bark", palette=(.7, 1))
        clumps.append((main[-1] + UP * .02, .2 + s.jitter(.015)))
        for t, turn in ((.4, 1.2), (.7, -1.1)):
            start = point_on(main, t)
            heading = (tangent_on(main, t) + direction(a + turn, .15)).normalized()
            twig = limb(start, heading, .19 + s.jitter(.02), .4, steps=3)
            s.tube(twig, [.012, .009, .006, .004], sides=5, cell="bark", palette=(.7, .95))
            clumps.append((twig[-1] + UP * .02, .16 + s.jitter(.015)))
    if s.leafiness < .6:
        for centre, radius in clumps:
            for j in range(3):
                shoot = limb(centre - UP * .03, direction(j * tau / 3 + centre.x * 9, .7), radius * .85, .3, steps=2)
                s.tube(shoot, [.005, .0035, .002], sides=3, cell="bark", palette=(.65, .9), cap=False)
                if s.season == "bare":
                    s.bud(shoot[-1], (shoot[-1] - shoot[-2]).normalized(), .014, .005, channel="stem", sides=3,
                          tone=(.5, .75))
    for centre, radius in clumps:
        clump(s, centre, radius)
    if s.season == "blossom":
        for centre, radius in clumps:
            bias = s.outward(centre).normalized()
            for k in range(12):
                out = sphere_point(k, 12, centre.y * 7, .9, -.5)
                at = centre + out * radius * (.6 + .25 * (k % 2))
                s.card(at - out * .02, out, out + UP * .3, .06, .06, "blossom", segs=(1, 2), fold=.5, curl=0,
                       tone=gray(.88 + .12 * (k % 2)), channel="flower", light=out * .6 + bias * .4, bend=.4)
    elif s.bloom:
        for centre, radius in clumps[:5 if s.fruit else None]:
            for k in range(2):
                out = sphere_point(k, 2, centre.x * 5, .7, 0)
                s.flower(centre + out * radius * .95, out + UP * .5, .04, segs=(1, 2), heart=.25, cup=.5)
    if s.fruit:
        for centre, radius in clumps[1:]:
            out = direction(centre.x * 13 + centre.y * 7, 0)
            at = centre + out * radius * .65 - UP * radius * .55
            s.tube([at + UP * .055, at + UP * .03], [.003, .003], sides=3, channel="detail", cap=False,
                   palette=(.35, .5))
            s.ball(at, .042, sides=7, rings=5, tone=(.78, 1))
    if s.season == "autumn":
        for k in range(8):
            a = k * 2.4
            at = direction(a) * (.12 + .05 * (k % 3)) + UP * .004
            s.card(at, direction(a + 1.4, -.05), UP, .07, .045, "serrate", segs=(1, 2), fold=.1, curl=0,
                   tone=s.leaf_tone(), light=UP, bend=.2)


export_forms(build, "small_tree", fruit=True, seasons=SEASONS)
