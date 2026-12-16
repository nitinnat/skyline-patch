from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, mix, rgb, species

# A round stone planter on a moulded foot, its bowl flaring to a rolled lip with a carved band below it, planted with
# creeping thyme and chamomile round a short stone pedestal. On the pedestal a bronze dial with hour marks and a
# gnomon that points north. The gnomon's shadow is the `Dial` the game turns and stretches with the sun: a thin wedge
# a unit long towards +z from the gnomon's foot.
STONE = rgb(0xb3aa98)
SHADE = rgb(0x9a917f)
MOSS = rgb(0x6b7d45)
SOIL = rgb(0x4a3426)
BRONZE = rgb(0x8a6a42)
VERDIGRIS = rgb(0x6a9a86)
MARK = rgb(0x4a3a26)
THYME = (rgb(0x55753c), rgb(0x8aa860))
CHAMOMILE = (rgb(0x6a8450), rgb(0x9ab878))
TOP, RADIUS = .53, .155

planter = Piece(353)
pick = planter.random

planter.lathe([(.27, 0, lit(SHADE, .7)), (.28, .025, SHADE), (.26, .05, lit(STONE, .95)), (.22, .07, lit(SHADE, .85)), (.25, .1, STONE),
               (.33, .2, lit(STONE, 1.02)), (.385, .27, lit(STONE, 1.05)), (.4, .29, lit(SHADE, .9)), (.405, .3, lit(STONE, 1.1)),
               (.43, .34, lit(STONE, 1.12)), (.425, .365, lit(STONE, 1.15)), (.39, .37, STONE), (.36, .345, lit(SHADE, .8))], (0, 0, 0), sides=24)
planter.lathe([(.36, .33, SOIL), (.2, .345, lit(SOIL, 1.1)), (.001, .34, SOIL)], (0, 0, 0), sides=24, weather=False)
for k in range(24):
    a = tau * (k + .5) / 24
    if pick.random() < .35:
        at = Vector((.425 * cos(a), .35, .425 * sin(a)))
        planter.face([at, at + Vector((.05 * cos(a + 1.6), -.04, .05 * sin(a + 1.6))), at + Vector((.02 * cos(a), -.07, .02 * sin(a)))],
                     [mix(STONE, MOSS, .6)] * 3, weather=False)

# The pedestal and the dial.
planter.lathe([(.08, .3, STONE), (.065, .36, lit(STONE, 1.05)), (.052, .44, STONE), (.06, .47, lit(STONE, 1.1)), (.085, .5, lit(STONE, 1.12)),
               (.09, TOP - .02, lit(STONE, 1.15))], (0, 0, 0), sides=12)
planter.lathe([(RADIUS + .01, TOP - .02, lit(BRONZE, .8)), (RADIUS + .012, TOP - .005, mix(BRONZE, VERDIGRIS, .35)), (RADIUS + .004, TOP, BRONZE),
               (RADIUS - .006, TOP + .004, lit(BRONZE, 1.15)), (RADIUS - .012, TOP, lit(BRONZE, 1.05)), (.001, TOP, lit(BRONZE, 1.1))], (0, 0, 0),
              sides=24, smooth=False)
for k in range(12):
    a = tau * k / 12
    out, side = Vector((sin(a), 0, cos(a))), Vector((cos(a), 0, -sin(a)))
    long = .03 if k % 3 == 0 else .018
    at = out * .12 + Vector((0, TOP + .0015, 0))
    w = .004 if k % 3 == 0 else .0028
    planter.face([at - side * w - out * long / 2, at + side * w - out * long / 2, at + side * w + out * long / 2, at - side * w + out * long / 2][::-1],
                 [MARK] * 4, weather=False)
planter.slab([(0, 0), (0, .085), (.11, 0)], .008, (0, TOP, -.01), mix(BRONZE, VERDIGRIS, .2), Matrix.Rotation(-pi / 2, 4, "Y"), bevel=.002)
planter.surface([Vector((.032, TOP + .001, 0)), Vector((-.032, TOP + .001, 0)), Vector((0, TOP + .001, 1))], [(0, 1, 2)], [lit(BRONZE, .5)] * 3, "Dial",
                weather=False)

# Thyme and chamomile round the pedestal, spilling a little over the lip.
for k in range(8):
    a = tau * k / 8 + .2
    at = Vector((cos(a) * .25, .345, sin(a) * .25))
    thyme = k % 2 == 0
    planter.blob(at + Vector((0, .02, 0)), (.085, .05, .085) if thyme else (.065, .045, .065), (THYME if thyme else CHAMOMILE)[0], sides=8, rings=2, lumps=.2)
    for i in range(16 if thyme else 12):
        b = pick.uniform(0, tau)
        d = pick.uniform(.01, .07)
        base = at + Vector((cos(b) * d, .045 - d * .3, sin(b) * d))
        planter.leaf(base, Vector((cos(b), pick.uniform(.6, 1.4), sin(b))), .045, *(THYME if thyme else CHAMOMILE), part="Sway", outline=species.CHERRY,
                     spokes=3, rings=1, width=1, droop=.3)
        if thyme:
            planter.blob(base + Vector((0, .025, 0)), (.008, .006, .008), pick.choice((rgb(0xc9b3e0), rgb(0xe2d4ef))), sides=5, rings=1, lumps=0, part="Sway")
        elif i % 2:
            planter.flower(base + Vector((0, .04, 0)), Vector((cos(b) * .3, 1, sin(b) * .3)), .016, (rgb(0xf4f0e6), rgb(0xfffaf0)),
                           (rgb(0xe8b82a), rgb(0xf6d36a)), part="Sway", petals=7, cup=.1, detail=1)

planter.export()
