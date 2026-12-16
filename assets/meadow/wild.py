from math import cos, sin, tau

from kit import GOLDEN, UP, across, heading, lit, mix, plane, ring, rgb
from mathutils import Vector

# Parts shared by the sown meadow's native wildflowers, each drawn in the same frame and scale as the meadow's own
# daisy: its root at the origin, about a unit and a half tall.
LEAF = rgb(0x557f3c)
STEM = rgb(0x5f8a40)
LANCE = ((0, 0, .8), (.35, -.5, .95), (.75, -.32, 1), (1, 0, 1.1), (.75, .32, 1), (.35, .5, .95))


# A loose clump of `count` lance leaves round the foot, arching out.
def basal(plant, count, length, width=.18, lean=.8, color=LEAF):
    pick = plant.random
    for k in range(count):
        out = heading(k * GOLDEN + pick.uniform(-.3, .3))
        plant.blade(out * .02, out, length * pick.uniform(.85, 1.1), width, lean, plant.tone(color, .06), lit(color, 1.14))


# A stem from the root to `top`, bowing through `bend`, with a pair of leaves part-way up.
def stem(plant, top, bend=Vector((0, 0, 0)), leaves=1, color=STEM):
    top = Vector(top)
    mid = top * .5 + bend
    plant.stalk([Vector((0, 0, 0)), mid, top], .05, color)
    for k in range(leaves):
        at = top * (.3 + .2 * k) + bend * .8
        for side in (-1, 1):
            out = heading(k * 1.9 + (0 if side > 0 else 3.1), .5).normalized()
            plant.fan(at, out, across(out), .2, LANCE, (.4, 0, 1.08), plant.tone(color, .05), cup=.2)
    return top


# A ray flower's head at `top` facing along `facing`: `rays` strap petals from `ray` to `tip` colour round a disc,
# drooping by `droop`, with the disc raised into a cone `cone` high.
def head(plant, top, facing, rays, length, ray, tip, disc, droop=0., cone=0., width=.1):
    pick = plant.random
    facing, a, b = plane(facing)
    for i in range(rays):
        angle = tau * (i + pick.uniform(-.15, .15)) / rays
        along = (a * cos(angle) + b * sin(angle) - facing * droop).normalized()
        plant.petal(top + along * .06, along, along.cross(facing).normalized(), length * pick.uniform(.9, 1.06), width, ray, tip)
    plant.fan(top + facing * .02, a, b, .09 + cone * .25, ring(8, .8), (0, 0, 1.15), disc, cup=-.5 - cone * 18, up=facing)


# A spike of `count` small florets up the stem from `low` to `high`, smaller and paler towards the tip.
def spike(plant, low, high, count, color, size=.11, open_=.6):
    pick = plant.random
    low, high = Vector(low), Vector(high)
    for k in range(count):
        t = k / (count - 1)
        at = low.lerp(high, t)
        out = heading(k * GOLDEN, open_ * (1 - t)).normalized()
        s = size * (1 - .55 * t)
        plant.fan(at, out, across(out), s, ring(5, .9), (0, 0, 1.12), lit(color, pick.uniform(.92, 1.06) + .1 * t), cup=-1.2)


# A dome of tiny flowers on short rays from `top`, as milkweed and yarrow carry them.
def umbel(plant, top, radius, count, color, heart=None, size=.06):
    pick = plant.random
    top = Vector(top)
    for k in range(count):
        r = radius * (k / count) ** .5
        out = heading(k * GOLDEN)
        at = top + out * r + UP * (radius * .45 * (1 - (r / radius) ** 2))
        facing = (UP + out * (r / radius) * .9).normalized()
        facing, a, b = plane(facing)
        plant.fan(at, a, b, size * pick.uniform(.85, 1.15), ring(5, .9), (0, 0, 1.12), plant.tone(color, .05), cup=-.6, up=facing)
        if heart:
            plant.fan(at + facing * .01, a, b, size * .35, ring(4, .9), (0, 0, 1.1), heart, cup=-.4, up=facing)


# An open cup of `count` broad petals at `top` facing along `facing`, with a small heart.
def cup(plant, top, facing, count, size, color, edge, heart, depth=.7):
    facing, a, b = plane(facing)
    broad = ((0, 0, .8), (.55, -.5, .98), (1, -.25, 1.06), (1.05, 0, 1.1), (1, .25, 1.06), (.55, .5, .98))
    pick = plant.random
    for i in range(count):
        angle = tau * (i + pick.uniform(-.08, .08)) / count
        along = (a * cos(angle) + b * sin(angle) + facing * depth).normalized()
        plant.fan(top, along, along.cross(facing).normalized(), size, broad, (.45, 0, 1.15), mix(color, edge, .3), cup=-.2, up=facing)
    plant.fan(top + facing * size * .15, a, b, size * .2, ring(6, .85), (0, 0, 1.1), heart, cup=-1, up=facing)


# Sword leaves fanned upright from the foot, as irises and pond-edge rushes stand: `count` long flat blades leaning out
# a little, the inner ones tallest.
def swords(plant, count, length, width=.14, lean=.12, color=LEAF):
    pick = plant.random
    for k in range(count):
        inner = 1 - k / max(count - 1, 1)
        out = heading(k * GOLDEN + pick.uniform(-.2, .2))
        tone = plant.tone(color, .06)
        plant.blade(out * .03, out, length * (.75 + .3 * inner) * pick.uniform(.92, 1.06), width, lean + .25 * (1 - inner),
                    tone, lit(tone, 1.14), twist=pick.uniform(-.3, .3))


# A lobelia's stems: a rosette of lance leaves and leafy stems each ending in a spike of lipped tubular flowers.
def lobelia(plant, flower, tops):
    basal(plant, 6, .38, width=.17)
    for top in tops:
        top = stem(plant, top, Vector((.02, 0, 0)), leaves=2)
        spike(plant, Vector(top) * .5, top, 13, flower, size=.12, open_=.85)
