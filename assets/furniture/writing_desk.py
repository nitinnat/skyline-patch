from math import cos, sin, tau

from mathutils import Vector

from kit import BRASS, CREAM, FLOOR, MUSTARD, Piece, RUST, SAGE, WALNUT, lit, rgb, spun

# A walnut writing desk two tiles long against the wall: a pedestal of three graduated drawers on the left with brass
# cup pulls, two tapered legs on the right joined by a stretcher to the pedestal, a moulded top with a leather inlay, and
# along its back a gallery of pigeonholes holding letters. On it lie a sheaf of paper and an open notebook, with a glass
# inkwell, a sage pen pot of pencils, and a brass desk lamp whose green-lined shade the game lights at dusk.
desk = Piece(650_1)
W, D = 1.44, .6
BACK = -.42
Z = BACK + D / 2
TOP = .76
FRONT = BACK + D
LEATHER = rgb(0x3f5a48)
PAPER = rgb(0xf5f0e4)

desk.box((W, .035, D), (0, TOP + .0175, Z), WALNUT, bevel=.01, shade=(.86, 1.06))
desk.box((W - .02, .02, D - .02), (0, TOP - .01, Z), lit(WALNUT, .86), bevel=.006)
desk.box((W - .3, .002, D - .2), (.05, TOP + .036, Z + .03), LEATHER, spread=.02, skip=("-y",))
inlay = [(.05 + sx * ((W - .3) / 2 - .012), TOP + .0375, Z + .03 + sz * ((D - .2) / 2 - .012)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
desk.piping(inlay, lit(BRASS, .9), .0025)

PED = .44
ped_x = -W / 2 + PED / 2 + .02
desk.box((PED, TOP - FLOOR - .02, D - .06), (ped_x, (TOP + FLOOR) / 2 - .01, Z - .01), lit(WALNUT, .92), bevel=.01, shade=(.82, 1.02))
desk.box((PED + .02, .05, D - .04), (ped_x, FLOOR + .025, Z - .01), lit(WALNUT, .8), bevel=.01)
y = TOP - .04
for k, tall in enumerate((.17, .21, .25)):
    desk.front(ped_x - PED / 2 + .025, y - tall, ped_x + PED / 2 - .025, y, FRONT - .04, WALNUT, rail=.04)
    mid = y - tall / 2
    desk.roundel([(.028, 0, lit(BRASS, .85)), (.03, .006, BRASS), (.026, .014, lit(BRASS, 1.25)), (.016, .018, BRASS)],
                 (ped_x, mid + .01, FRONT - .01), sides=12, part="Gloss")
    desk.box((.05, .012, .012), (ped_x, mid - .012, FRONT - .006), lit(BRASS, 1.1), bevel=.004, part="Gloss", spread=0)
    y -= tall + .012

for z in (BACK + .06, FRONT - .06):
    desk.turned([(.016, FLOOR - .004), (.018, FLOOR + .03), (.022, .2), (.026, .45), (.03, .66), (.034, .68), (.034, TOP - .01)], W / 2 - .06, z,
                WALNUT, sides=10)
desk.box((.04, .1, D - .14), (W / 2 - .06, TOP - .06, Z), lit(WALNUT, .9), bevel=.006)
desk.box((W - PED - .12, .1, .03), (ped_x + PED / 2 + (W - PED - .12) / 2, TOP - .06, FRONT - .07), lit(WALNUT, .95), bevel=.006)
desk.front(ped_x + PED / 2 + .04, TOP - .1, W / 2 - .12, TOP - .02, FRONT - .055, WALNUT, rail=.02)
desk.knob((ped_x + PED / 2 + W / 2 - .08) / 2, TOP - .06, FRONT - .02, BRASS, .016)
desk.box((W - PED - .12, .03, .03), (ped_x + PED / 2 + (W - PED - .12) / 2, .14, Z), lit(WALNUT, .86), bevel=.006)

GAL = (.32, .16)
gy = TOP + .035
gz = BACK + GAL[1] / 2 + .01
desk.box((W - .04, GAL[0], .016), (0, gy + GAL[0] / 2, BACK + .018), lit(WALNUT, .78), bevel=.004)
desk.box((W - .02, .024, GAL[1] + .02), (0, gy + GAL[0] + .012, gz), WALNUT, bevel=.008, shade=(.9, 1.06))
desk.box((W - .04, .018, GAL[1]), (0, gy + .14, gz), lit(WALNUT, .96), bevel=.004)
for k in range(7):
    x = -W / 2 + .02 + k * (W - .04) / 6
    desk.box((.018, GAL[0], GAL[1]), (x, gy + GAL[0] / 2, gz), lit(WALNUT, 1.02), bevel=.004)
for k in range(6):
    x = -W / 2 + .02 + (k + .5) * (W - .04) / 6
    pick = desk.random
    for n in range(pick.randint(1, 3)):
        w, h = pick.uniform(.12, .16), pick.uniform(.06, .1)
        desk.box((w, h, .006), (x + pick.uniform(-.02, .02), gy + .145 + .009 + h / 2, gz - .03 + n * .025),
                 lit(pick.choice((CREAM, PAPER, rgb(0xe8d9b8), rgb(0xd9e2e6))), 1), spun(pick.uniform(-.08, .08), "Z"), spread=.02)
    if k % 2 == 0:
        for n in range(pick.randint(2, 4)):
            desk.box((pick.uniform(.15, .18), .014, GAL[1] - .03), (x, gy + .009 + n * .016, gz + .005), lit(PAPER, .96 - .03 * n),
                     spun(pick.uniform(-.06, .06)), spread=.02)
    else:
        for n in range(3):
            desk.book(x - .06 + n * .05, gy, gz + GAL[1] / 2, .04, .12 - n * .01, GAL[1] - .02, (RUST, SAGE, MUSTARD)[(k + n) % 3])

desk.box((.3, .012, .22), (-.06, TOP + .041, -.02), PAPER, spun(-.15), spread=0, bevel=.002)
for k in range(5):
    desk.box((.22, .0012, .003), Vector((-.06, TOP + .0476, -.02)) + spun(-.15).to_3x3() @ Vector((0, 0, -.07 + k * .035)), rgb(0x8a8f9a),
             spun(-.15), spread=0, skip=("-y",))
book = Vector((-.42, TOP + .037, .02))
for side in (-1, 1):
    desk.box((.17, .016, .23), book + Vector((side * .088, .008, 0)), RUST if side < 0 else lit(RUST, .9), spun(.12), bevel=.004)
    desk.box((.16, .006, .22), book + Vector((side * .085, .019, 0)), PAPER, spun(.12), spread=0)
desk.tube([(-.32, TOP + .06, -.02), (-.18, TOP + .045, .06)], [.004, .004], rgb(0x2e2622), sides=5)

ink = Vector((.2, TOP + .036, -.1))
desk.lathe([(.035, 0, rgb(0x8fb0b8)), (.04, .01, rgb(0xa9c6cc)), (.04, .04, rgb(0xa9c6cc)), (.02, .05, rgb(0x8fb0b8)), (.014, .065, rgb(0x6f8a90))],
           ink, sides=12, part="Gloss")
desk.lathe([(.02, .065, BRASS), (.022, .072, lit(BRASS, 1.2)), (.005, .08, BRASS)], ink, sides=10, part="Gloss")
pens = Vector((.3, TOP + .036, -.18))
desk.lathe([(.032, 0, lit(SAGE, .8)), (.036, .005, SAGE), (.034, .1, lit(SAGE, 1.1)), (.03, .1, lit(SAGE, .6)), (.03, .09, lit(SAGE, .4))],
           pens, sides=14, part="Gloss")
for k, color in enumerate((MUSTARD, RUST, rgb(0x4f5f58), CREAM)):
    a = tau * k / 4 + .3
    foot = pens + Vector((.014 * cos(a), .02, .014 * sin(a)))
    tip = foot + Vector((.03 * cos(a), .15, .03 * sin(a)))
    desk.tube([foot, tip], [.004, .004], color, sides=6)
    desk.tube([tip, tip + (tip - foot).normalized() * .012], [.004, .0008], rgb(0x2e2622), sides=6)

lamp = Vector((.52, TOP + .036, -.2))
desk.lathe([(.07, 0, lit(BRASS, .8)), (.074, .008, BRASS), (.065, .022, lit(BRASS, 1.2)), (.02, .03, BRASS), (.014, .04, BRASS)], lamp, sides=20,
           part="Gloss")
elbow = lamp + Vector((-.02, .34, .02))
head = elbow + Vector((-.14, -.02, .1))
desk.tube([lamp + Vector((0, .035, 0)), elbow], [.009, .009], BRASS, sides=8, part="Gloss")
desk.tube([elbow, head], [.008, .008], BRASS, sides=8, part="Gloss")
desk.lathe([(.016, -.012, BRASS), (.018, .012, lit(BRASS, 1.2))], elbow, sides=8, part="Gloss")
spin = Vector((0, -1, 0)).rotation_difference(Vector((-.3, -1, .2)).normalized()).to_matrix().to_4x4()
cone = [(.03, 0), (.06, .045), (.095, .1), (.1, .11)]
faces = [(k * 20 + i, k * 20 + (i + 1) % 20, (k + 1) * 20 + (i + 1) % 20, (k + 1) * 20 + i) for k in range(len(cone) - 1) for i in range(20)]
for inner, part, color, ring_faces in ((1, "Gloss", lit(LEATHER, 1.1), faces), (.94, "Lamp", (1, 1, 1), [f[::-1] for f in faces])):
    points = [head + spin.to_3x3() @ Vector((r * inner * cos(tau * i / 20), -h, r * inner * sin(tau * i / 20))) for r, h in cone for i in range(20)]
    desk.surface(points, ring_faces, [color] * len(points), part, smooth=True)

desk.export()
