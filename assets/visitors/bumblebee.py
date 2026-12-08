import sys
from math import cos, pi, sin
from pathlib import Path
from random import Random

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, insect_wings, orb, quill, rgb, shade

ink, velvet, ochre, gold, glint = map(rgb, ("231c25", "4d3b40", "ad611e", "f6c739", "cbb6a0"))


def coat(p):
    stripe = max((.02 - p.y) * 15, (.18 - abs(p.y - .28)) * 16)
    tips = blend(ochre, gold, .52 + p.z * 1.65)
    return shade(blend(blend(ink, velvet, .38 + p.z * 1.4), tips, stripe), p, .08)


thorax = ((0, -.09, .011), (.246, .242, .219))
abdomen = ((0, .266, -.027), (.253, .306, .224))
parts = [
    orb("Thorax", *thorax, coat, 14, 9),
    orb("Abdomen", *abdomen, coat, 14, 12),
    orb("Face", (0, -.32, -.038), (.151, .127, .138), lambda p: shade(velvet, p, .027), 12, 6),
]
rng = Random(55)
for center, radii in (thorax, abdomen):
    for row, latitude in enumerate((-.42, .01, .46, .9)):
        for i in range(8):
            a = (i + .5 * (row % 2)) * 2 * pi / 8 + rng.uniform(-.13, .13)
            direction = (cos(latitude) * cos(a), cos(latitude) * sin(a), sin(latitude))
            length = rng.uniform(.026, .047)
            start = tuple(c + (r - .011) * d for c, r, d in zip(center, radii, direction))
            end = tuple(c + (r + length) * d for c, r, d in zip(center, radii, direction))
            parts.append(quill("Tuft", start, (end[0], end[1] + .019, end[2]),
                               .012, .011, coat, 4, 1))

for side in (-1, 1):
    parts.extend([
        orb("Eye", (side * .111, -.377, -.014), (.054, .065, .079),
            lambda p: blend(ink, glint, max(0, p.z * 9 + .15) ** 3 * .48), 10, 5),
        quill("Antenna", (side * .035, -.404, .016), (side * .10, -.477, .131),
              .019, .016, lambda _: ink, 6, 2),
        quill("Antenna tip", (side * .088, -.468, .119), (side * .154, -.534, .134),
              .014, .014, lambda _: velvet, 5, 2),
    ])
    for i, y in enumerate((-.26, -.128, .031)):
        parts.append(quill("Leg", (side * .128, y, -.104), (side * (.27 + i * .018), y + .105, -.274),
                           .031, .027, lambda p: shade(ink, p, .028), 5, 2))

assemble("Bumblebee", parts)
insect_wings((.126, -.13, .125), [
    [(.126, -.13, -.094, .125), (.263, -.156, -.007, .171), (.405, -.123, .108, .199),
     (.525, -.045, .202, .213), (.62, .052, .224, .215), (.662, .128, .204, .212),
     (.656, .163, .18, .21)],
    [(.135, -.017, .061, .118), (.285, .044, .175, .141), (.427, .141, .254, .157),
     (.52, .21, .26, .161), (.537, .237, .25, .159)],
], rgb("d6deec"), rgb("a997a4"))
export()
