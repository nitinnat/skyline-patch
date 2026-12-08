import sys
from math import cos, tau
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from sculpt import assemble, blend, export, insect_wings, orb, quill, rgb, shade

coal, bronze, lemon, garnet, glass = map(rgb, ("261e22", "70432e", "fbd14a", "75342d", "c9e7ed"))


def marks(p):
    stripe = cos(tau * (p.y - .21 - abs(p.x) * .20 + p.x ** 2) / .18)
    edges = min(1, max(0, (p.y - .115) * 28), max(0, (.551 - p.y) * 30))
    return shade(blend(coal, lemon, (stripe - .05) * 2.8 * edges * max(0, min(1, .83 + 7 * p.z))), p, .023)


parts = [
    quill("Striped flattened abdomen", (0, .058, .001), (0, .666, -.037),
          .192, .087, marks, 14, 21, .62),
    orb("Bronze thorax", (0, -.057, .014), (.177, .205, .132),
        lambda p: shade(blend(coal, bronze, .47 + p.z * 3 + .17 * cos(p.x * 54)), p, .025), 14, 7),
    orb("Face", (0, -.271, .009), (.160, .121, .132),
        lambda p: blend(bronze, lemon, max(0, 1 - abs(p.x) * 10) * max(0, -p.y - .24) * 6), 12, 6),
]
for side in (-1, 1):
    def eye(p):
        highlight = 1 - ((p.y + .342) / .102) ** 2 - ((p.z - .087) / .076) ** 2
        return shade(blend(blend(garnet, coal, (.069 - p.z) * 6), rgb("bf876c"), highlight * .78), p, .025)

    parts.extend([
        orb("Compound eye", (side * .077, -.304, .04), (.099, .113, .132), eye, 13, 8),
        quill("Short antenna", (side * .026, -.378, .014), (side * .052, -.427, .014),
              .016, .014, lambda _: coal, 6, 2),
    ])
    for i, y in enumerate((-.233, -.123, .001)):
        knee = (side * (.185 + .015 * i), y + .026, -.106)
        parts.extend([
            quill("Leg", (side * .07, y, -.032), knee, .015, .018, lambda _: bronze, 6, 2),
            quill("Tarsus", (side * (.174 + .015 * i), y + .02, -.101),
                  (side * (.225 + .02 * i), y + .112, -.171), .009, .012, lambda _: coal, 5, 2),
        ])

assemble("FlowerFly", parts)
insect_wings((.114, -.124, .086), [
    [(.114, -.136, -.097, .086), (.25, -.123, .024, .097), (.436, -.080, .16, .109),
     (.61, .013, .289, .119), (.752, .104, .319, .123), (.827, .197, .284, .125),
     (.836, .237, .257, .126)],
], glass, rgb("afabb1"))
export()
