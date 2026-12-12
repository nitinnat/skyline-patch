from math import cos, sin, tau

from mathutils import Vector

from kit import BRASS, FLOOR, IRON, Piece, lit, rgb

# A standard lamp: a stepped cast-iron foot, a brass column in two lengths joined by a turned knuckle, a switch, a harp
# and a pleated linen shade the game lights at dusk, banded in brass, with a finial on top.
lamp = Piece(408_6)

lamp.lathe([(.155, FLOOR - .004, lit(IRON, .7)), (.16, FLOOR + .008, IRON), (.158, FLOOR + .022, lit(IRON, 1.25)), (.13, FLOOR + .03, IRON),
            (.12, FLOOR + .045, lit(IRON, 1.15)), (.07, FLOOR + .06, IRON), (.04, FLOOR + .08, lit(IRON, 1.3)), (.028, FLOOR + .1, IRON)],
           (0, 0, 0), sides=28, part="Gloss")
lamp.lathe([(.03, FLOOR + .095, BRASS), (.036, FLOOR + .11, lit(BRASS, 1.2)), (.018, FLOOR + .125, BRASS)], (0, 0, 0), sides=12, part="Gloss")
lamp.tube([(0, FLOOR + .12, 0), (0, .82, 0)], [.0155, .0155], BRASS, sides=10, part="Gloss", flat=Vector((1, 0, 0)))
lamp.lathe([(.016, .8, BRASS), (.028, .815, lit(BRASS, 1.15)), (.032, .84, BRASS), (.028, .865, lit(BRASS, 1.2)), (.015, .88, BRASS)],
           (0, 0, 0), sides=12, part="Gloss")
lamp.tube([(0, .87, 0), (0, 1.42, 0)], [.013, .013], BRASS, sides=10, part="Gloss", flat=Vector((1, 0, 0)))
lamp.lathe([(.014, 1.41, BRASS), (.03, 1.425, lit(BRASS, 1.1)), (.034, 1.46, lit(BRASS, 1.25)), (.026, 1.49, BRASS), (.012, 1.5, BRASS)],
           (0, 0, 0), sides=12, part="Gloss")
lamp.rod((.03, 1.46, 0), (.06, 1.46, 0), .006, BRASS, part="Gloss")
lamp.lathe([(.009, 1.455, rgb(0x3a2c22)), (.011, 1.462, rgb(0x3a2c22)), (.006, 1.468, rgb(0x3a2c22))], (.064, 0, 0), sides=6)
for side in (-1, 1):
    lamp.tube([(side * .02, 1.49, 0), (side * .14, 1.52, 0), (side * .15, 1.6, 0), (side * .02, 1.72, 0)], [.004] * 4, BRASS, sides=4,
              part="Gloss", flat=Vector((0, 0, 1)))

PLEATS = 22
low, high = 1.47, 1.76
sides = PLEATS * 2
shade = [Vector((r * (1 + .04 * (i % 2)) * cos(tau * i / sides), y, r * (1 + .04 * (i % 2)) * sin(tau * i / sides)))
         for r, y in ((.245, low), (.21, (low * 2 + high) / 3), (.175, (low + high * 2) / 3), (.14, high)) for i in range(sides)]
lamp.surface(shade, [(k * sides + i, k * sides + (i + 1) % sides, (k + 1) * sides + (i + 1) % sides, (k + 1) * sides + i)
                     for k in range(3) for i in range(sides)], [(1, 1, 1)] * len(shade), "Lamp", smooth=False)
for r, y in ((.247, low), (.142, high)):
    lamp.band([(r, y - .006, BRASS), (r + .004, y, lit(BRASS, 1.2)), (r, y + .006, BRASS)], (0, 0, 0), sides=PLEATS * 2, part="Gloss")
lamp.lathe([(.012, 1.715, BRASS), (.022, 1.735, lit(BRASS, 1.2)), (.018, 1.76, BRASS), (.024, 1.78, lit(BRASS, 1.25)), (.002, 1.81, BRASS)],
           (0, 0, 0), sides=10, part="Gloss")

lamp.export()
