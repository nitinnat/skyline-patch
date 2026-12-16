import sys
from math import cos, pi, sin, tau
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parents[1] / "visitors"))
from sculpt import assemble, blend, export, loft, orb, quill, rgb, shade

key = sys.argv[sys.argv.index("--") + 1]
# A full-grown caterpillar, head to tail, against the adult's 0.63-long body in the visitor models.
LENGTH = 1.0
SEGMENTS = 13


def body(name, rings, paint, girth=1.0, hump=None):
    """A caterpillar's body as a tube along z, tail at 0 and head at LENGTH, its back at +y: each segment swells
    and narrows to a fold, and it arches a little as one resting on a leaf does."""
    profile = [(0, 0, 0, 0, 0)]
    for i in range(1, rings):
        t = i / rings
        fold = 1 - .13 * sin(pi * t * SEGMENTS) ** 8
        taper = sin(pi / 2 * min(1, t / .1)) ** .5 * (1 - .22 * t)
        swell = 1 + (hump(t) if hump else 0)
        r = .085 * girth * taper * fold * swell
        profile.append((0, .03 * sin(pi * t) + r * .1, t * LENGTH * .93, r, r * .86))
    profile.append((0, .02, LENGTH * .94, 0, 0))
    return loft(name, profile, 12, paint)


def head(color, ink):
    parts = [orb("Head", (0, .015, LENGTH * .935), (.068, .062, .06), lambda p: shade(color, p, .03), 10, 4)]
    for side in (-1, 1):
        parts.append(orb("Eyelet", (side * .042, .0, LENGTH * .975), (.012, .012, .01), lambda _: ink, 6, 2))
    return parts


def legs(color, segments=((.86, .80, .74), (.22, .30, .38, .46, .02))):
    """Three pairs of true legs under the front and the stubby prolegs under the middle and the tail."""
    true, pro = segments
    parts = []
    for side in (-1, 1):
        for z in true:
            parts.append(quill("Leg", (side * .045, -.04, z * LENGTH), (side * .055, -.095, (z + .02) * LENGTH),
                               .011, .011, lambda _: color, 5, 1))
        for z in pro:
            parts.append(orb("Proleg", (side * .05, -.065, (z + .05) * LENGTH), (.022, .03, .028),
                             lambda p: shade(color, p, .03), 6, 2))
    return parts


def bands(t, stripes):
    """The colour of a ring at `t` along the body from a list of (start, colour) runs."""
    color = stripes[0][1]
    for start, swatch in stripes:
        if t >= start:
            color = swatch
    return color


def spines(rows, color, length=.045, tips=None):
    """Branched spines on most segments, as the brush-footed caterpillars carry."""
    parts = []
    for s in range(2, SEGMENTS - 1):
        z = (s + .5) / SEGMENTS * LENGTH * .93
        for a in rows:
            base = (.08 * cos(a), .03 + .075 * sin(a), z)
            tip = (.08 * cos(a) + length * cos(a), .03 + .075 * sin(a) + length * sin(a), z + .01)
            parts.append(quill("Spine", base, tip, .007, .007, lambda _: color, 4, 1, .5))
            if tips:
                parts.append(orb("Spine tip", tip, (.009, .009, .009), lambda _: tips, 4, 1))
    return parts


def lay_down(part):
    """Turns the body from along z to along -y with its back up, as the visitors face, and returns it."""
    part.rotation_euler = (pi / 2, 0, 0)
    bpy.context.view_layer.objects.active = part
    part.select_set(True)
    bpy.ops.object.transform_apply(rotation=True)
    part.select_set(False)
    return part


def hanging(name, length, girth, paint, extras=()):
    """A chrysalis hung head down from a silk pad at its tail: the cremaster at the origin, its body below."""
    profile = [(0, 0, 0, 0, 0), (0, 0, -.025, .012, .012), (0, 0, -.05, .018, .018)]
    rings = 14
    for i in range(1, rings):
        t = i / rings
        r = girth * sin(pi * min(1, .12 + t * .9)) ** .7
        profile.append((0, .01 * sin(pi * t), -.05 - t * length, r, r * .92))
    profile.append((0, 0, -.06 - length, 0, 0))
    return assemble(name, [loft("Case", profile, 12, paint), *extras])


def girdled(name, length, girth, paint, horns, extras=()):
    """A chrysalis held head up against a stem by a silk girdle, leaning out from it, its tail at the origin."""
    profile = [(0, 0, 0, 0, 0)]
    rings = 14
    for i in range(1, rings):
        t = i / rings
        r = girth * sin(pi * min(1, .1 + t * .95)) ** .8 * (1 + .25 * sin(pi * t * 1.4))
        profile.append((0, .05 * sin(pi * t) * t, t * length, r, r * .8))
    profile.append((0, .04, length + .02, 0, 0))
    parts = [loft("Case", profile, 12, paint), *extras]
    for side in (-1, 1):
        parts.append(quill("Horn", (side * .02, .02, length * .93), (side * .035, .04 * horns, length + .05 * horns),
                           .012, .012, paint, 5, 1))
    parts.append(quill("Girdle", (-.07, -.03, length * .35), (.07, -.03, length * .35), .005, .005,
                       lambda _: rgb("e8e2cf"), 4, 2, .2))
    case = assemble(name, parts)
    case.rotation_euler = (-.35, 0, 0)
    bpy.context.view_layer.objects.active = case
    case.select_set(True)
    bpy.ops.object.transform_apply(rotation=True)
    case.select_set(False)
    return case


def monarch():
    white, yellow, ink = map(rgb, ("f4f1e6", "f2c21b", "1c1a1e"))

    def stripe(p):
        t = p.z / LENGTH
        phase = (t * SEGMENTS) % 1
        color = ink if phase < .22 or .5 < phase < .6 else yellow if .3 < phase < .44 else white
        if p.y < -.04:
            color = blend(color, ink, .5)
        return shade(color, p, .02)

    parts = [body("Caterpillar", 52, stripe, 1.05), *head(blend(white, ink, .1), ink), *legs(ink)]
    for z, length in ((.86, .16), (.13, .1)):
        for side in (-1, 1):
            base = (side * .035, .07, z * LENGTH)
            parts.append(quill("Filament", base, (side * .07, .07 + length, (z + .08 * (1 if z > .5 else -1)) * LENGTH),
                               .009, .009, lambda _: ink, 5, 3, .4))
    lay_down(assemble("Caterpillar", parts))

    jade, gold = rgb("6fbf8a"), rgb("e9b93c")

    def case(p):
        t = -p.z
        band = abs(t - .21) < .02
        dotted = any(abs(t - d) < .012 and cos(a * p.x * 50) > .4 for d, a in ((.25, 1), (.47, 1.3)))
        color = ink if band and p.y > 0 and abs(t - .21) < .008 else gold if band or dotted else jade
        return shade(blend(color, rgb("9fdcb0"), .25 * max(0, p.y / .15)), p, .02)

    hanging("Chrysalis", .5, .14, case)


def cabbage_white():
    green, pale, yellow = map(rgb, ("6c9a3a", "8fb855", "e8d44a"))

    def velvet(p):
        t = p.z / LENGTH
        color = blend(green, pale, .3 + .3 * max(0, sin(t * SEGMENTS * tau)))
        if abs(p.x) < .014 and p.y > .07:
            color = yellow
        if abs(p.y) < .012 and (t * SEGMENTS) % 1 < .3:
            color = yellow
        return shade(color, p, .028)

    lay_down(assemble("Caterpillar", [body("Caterpillar", 52, velvet, .8), *head(green, rgb("2b3820")),
                                      *legs(blend(green, pale, .5))]))

    def case(p):
        return shade(blend(rgb("8aac56"), rgb("c9d59a"), .4 + .4 * sin(p.z * 9)), p, .025)

    girdled("Chrysalis", .48, .085, case, 1.6)


def painted_lady():
    ink, smoke, yellow = map(rgb, ("221d1f", "5a5052", "e7c75a"))

    def mottle(p):
        t = p.z / LENGTH
        color = blend(ink, smoke, .4 + .4 * sin(t * 60 + p.x * 40))
        if -.02 < p.y < .03 and abs(p.x) > .06:
            color = blend(color, yellow, .8)
        return shade(color, p, .03)

    parts = [body("Caterpillar", 52, mottle, .95), *head(ink, smoke), *legs(ink),
             *spines((pi / 2, pi / 5, 4 * pi / 5), rgb("c9b98a"))]
    lay_down(assemble("Caterpillar", parts))

    bronze, gold = rgb("8a7458"), rgb("d8b25a")

    def case(p):
        color = gold if (-p.z * 12) % 1 < .12 and p.y > .03 else bronze
        return shade(blend(color, rgb("b19c7b"), .3 * max(0, sin(p.x * 30))), p, .03)

    knobs = [orb("Knob", (side * .06, .09, -z), (.016, .016, .016), lambda _: gold, 5, 2)
             for side in (-1, 1) for z in (.2, .3, .4)]
    hanging("Chrysalis", .46, .12, case, knobs)


def red_admiral():
    ink, cream, rust = map(rgb, ("27201f", "eadfc0", "7c4a34"))

    def speckle(p):
        t = p.z / LENGTH
        color = blend(ink, rust, .35 + .35 * sin(t * 47 + p.x * 21))
        if -.03 < p.y < .01 and abs(p.x) > .06 and (t * SEGMENTS) % 1 < .45:
            color = cream
        return shade(color, p, .03)

    parts = [body("Caterpillar", 52, speckle, .95), *head(ink, rust), *legs(ink),
             *spines((pi / 2, pi / 5, 4 * pi / 5), rgb("d7cdb2"))]
    lay_down(assemble("Caterpillar", parts))

    brown, gold = rgb("6e5a45"), rgb("cfa64a")

    def case(p):
        color = gold if (-p.z * 10) % 1 < .1 and abs(p.x) > .05 else brown
        return shade(blend(color, rgb("8f7a60"), .35 * max(0, p.y / .12)), p, .03)

    knobs = [orb("Knob", (side * .055, .085, -z), (.014, .014, .014), lambda _: gold, 5, 2)
             for side in (-1, 1) for z in (.18, .28, .38)]
    hanging("Chrysalis", .44, .12, case, knobs)


def clouded_sulphur():
    green, deep, white, red = map(rgb, ("6fa03e", "4e7a2a", "f1f0df", "c8482f"))

    def lined(p):
        color = blend(deep, green, .5 + .5 * max(0, p.y / .08))
        if -.01 < p.y < .012 and abs(p.x) > .06:
            color = red if -.002 < p.y < .004 else white
        return shade(color, p, .025)

    lay_down(assemble("Caterpillar", [body("Caterpillar", 52, lined, .78), *head(green, deep), *legs(deep)]))

    def case(p):
        return shade(blend(rgb("7aa64a"), rgb("d9d99a"), .5 * max(0, sin(p.z * 6))), p, .025)

    girdled("Chrysalis", .44, .09, case, .8)


def eastern_tiger_swallowtail():
    green, pale, yellow, ink = map(rgb, ("5f9a3a", "9cc46a", "f1c534", "1d1b1a"))
    eye_z, band_z = .8, .7

    def smooth_green(p):
        t = p.z / LENGTH
        color = blend(green, pale, .3 + .3 * max(0, p.y / .1))
        if abs(t - band_z) < .015 and p.y > .02:
            color = ink if abs(t - band_z) < .006 else yellow
        if p.y < -.03:
            color = blend(color, rgb("a58d5c"), .5)
        return shade(color, p, .02)

    swollen = lambda t: .45 * max(0, sin(pi * (t - .6) / .3)) if .6 < t < .9 else 0  # noqa: E731
    parts = [body("Caterpillar", 52, smooth_green, 1.05, swollen), *head(pale, ink), *legs(blend(green, pale, .4))]
    for side in (-1, 1):
        at = (side * .07, .09, eye_z * LENGTH)
        parts.extend([
            orb("False eye", at, (.03, .022, .034), lambda _: yellow, 8, 3),
            orb("False pupil", (side * .083, .1, eye_z * LENGTH + .004), (.016, .012, .018), lambda _: ink, 6, 2),
            orb("False glint", (side * .09, .108, eye_z * LENGTH + .01), (.005, .004, .005),
                lambda _: rgb("dfe9f2"), 4, 1),
        ])
    lay_down(assemble("Caterpillar", parts))

    def case(p):
        return shade(blend(rgb("7c9a4c"), rgb("b89e6c"), .45 + .3 * sin(p.z * 14 + p.x * 9)), p, .03)

    girdled("Chrysalis", .5, .1, case, 1.2)


{
    "monarch": monarch,
    "cabbage_white": cabbage_white,
    "painted_lady": painted_lady,
    "red_admiral": red_admiral,
    "clouded_sulphur": clouded_sulphur,
    "eastern_tiger_swallowtail": eastern_tiger_swallowtail,
}[key]()
export()
