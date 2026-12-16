from math import cos, pi, sin, tau

from mathutils import Matrix, Vector

from kit import Piece, lit, rgb

# A moth sheet as recorders hang one: a cotton sheet pegged to a rope between two ash poles, its foot spread on the
# grass, and a bulb in a wire cage on a stake in front of it, the glass the game lights at dusk. An open egg box waits
# at the foot for the moths to rest in.
COTTON = rgb(0xf1ece0)
SHADE = rgb(0xd9d2c2)
ASH = rgb(0xc49a68)
ROPE = rgb(0xb8a27c)
PEG = rgb(0xa77b4e)
IRON = rgb(0x34383d)
BRASS = rgb(0xc8a04a)
GLASS = rgb(0xfff1c8)
CARD = rgb(0xb9a58a)

sheet = Piece(711)
pick = sheet.random
WIDTH, TOP, FOOT, SPREAD = .78, 1.22, .05, .28
POLE = .43


def hang(x, y):
    """Where the hanging cloth sits: folds that deepen towards the foot and a sag between the pegs."""
    down = (TOP - y) / (TOP - FOOT)
    fold = .018 * sin(x * 23 + 1.3) * (.3 + down) + .008 * sin(x * 41)
    return Vector((x, y - .025 * cos(pi * x / WIDTH) * (1 - down), fold - .02 * down))


# The hanging cloth, each cell its own face so its creases shade crisply, darker in the folds.
ACROSS, DOWN = 12, 8
for i in range(ACROSS):
    for j in range(DOWN):
        x0, x1 = -WIDTH / 2 + WIDTH * i / ACROSS, -WIDTH / 2 + WIDTH * (i + 1) / ACROSS
        y0, y1 = TOP - (TOP - FOOT) * j / DOWN, TOP - (TOP - FOOT) * (j + 1) / DOWN
        corners = [hang(x0, y0), hang(x1, y0), hang(x1, y1), hang(x0, y1)]
        tones = [lit(COTTON if c.z > -.005 else SHADE, pick.uniform(.97, 1.03)) for c in corners]
        sheet.face(corners, tones, weather=False)
        sheet.face(corners[::-1], [lit(tone, .9) for tone in tones[::-1]], weather=False)

# The foot of the sheet spread forward over the grass, rumpled.
for i in range(ACROSS):
    for j in range(4):
        x0, x1 = -WIDTH / 2 + WIDTH * i / ACROSS, -WIDTH / 2 + WIDTH * (i + 1) / ACROSS
        z0, z1 = SPREAD * j / 4, SPREAD * (j + 1) / 4
        corners = [Vector((x, .006 + .006 * sin(x * 17 + z * 11) * (z > 0), z - .02)) for x, z in ((x0, z0), (x0, z1), (x1, z1), (x1, z0))]
        sheet.face(corners, [lit(COTTON, .93 + .08 * c.y / .012) for c in corners], weather=False)

# Two ash poles driven into the grass, the rope between their tops and a guy line from each to a peg behind.
for side in (-1, 1):
    foot, top = Vector((side * POLE, -.02, -.03)), Vector((side * POLE, TOP + .1, -.03))
    sheet.beam(foot, top, (.032, .032), ASH, bevel=.006)
    sheet.lathe([(.024, TOP + .1, lit(ASH, .85)), (.001, TOP + .13, lit(ASH, .85))], (side * POLE, 0, -.03), sides=6, smooth=False)
    stake = Vector((side * (POLE + .04), 0, -.38))
    sheet.tube([top - Vector((0, .02, 0)), stake], [.005, .005], ROPE, sides=4)
    sheet.box((.022, .07, .022), stake + Vector((0, .02, 0)), PEG, Matrix.Rotation(-.4, 4, "X"), bevel=.004)
rope = [Vector((x, TOP + .035 - .03 * cos(pi * x / (2 * POLE)), -.01)) for x in (-POLE, -.2, 0, .2, POLE)]
sheet.tube(rope, [.007] * len(rope), ROPE, sides=5)

# Wooden pegs holding the cloth to the rope.
for x in (-.36, -.18, 0, .18, .36):
    at = Vector((x, TOP + .02 - .03 * cos(pi * x / (2 * POLE)), -.005))
    for lean in (-1, 1):
        sheet.box((.012, .06, .008), at + Vector((lean * .005, 0, lean * .004)), lit(PEG, 1 + .05 * lean), bevel=.002)

# The light: an iron stake in front of the sheet, an arm and a bulb in a wire cage under a brass cap.
base = Vector((.12, 0, .4))
head = base + Vector((0, 1.05, 0))
sheet.beam(base, head, (.018, .018), IRON, bevel=.003)
arm = head + Vector((0, 0, -.16))
sheet.beam(head, arm, (.014, .014), IRON, bevel=.003)
bulb = arm - Vector((0, .1, 0))
sheet.lathe([(.001, bulb.y - .055, GLASS), (.032, bulb.y - .04, GLASS), (.04, bulb.y, GLASS), (.026, bulb.y + .04, GLASS),
             (.016, bulb.y + .055, GLASS)], (bulb.x, 0, bulb.z), sides=12, part="Lamp", weather=False)
sheet.lathe([(.02, bulb.y + .05, BRASS), (.024, bulb.y + .075, lit(BRASS, 1.1)), (.012, bulb.y + .09, BRASS),
             (.006, arm.y, IRON)], (bulb.x, 0, bulb.z), sides=10, weather=False)
for k in range(6):
    a = tau * k / 6
    out = Vector((cos(a), 0, sin(a)))
    sheet.tube([bulb + Vector((0, .07, 0)) + out * .02, bulb + out * .052, bulb - Vector((0, .065, 0)) + out * .012],
               [.0025] * 3, IRON, sides=4)

# An open cardboard egg box at the foot of the sheet, its cups where the moths settle.
box = Vector((-.18, .012, .15))
turn = Matrix.Rotation(.25, 4, "Y")
sheet.box((.22, .02, .1), box, CARD, turn, bevel=.004, shade=(.85, 1.05))
for i in range(4):
    for j in range(2):
        cup = box + turn @ Vector((-.075 + .05 * i, .012, -.022 + .044 * j))
        sheet.lathe([(.018, 0, lit(CARD, .75)), (.02, .018, CARD), (.001, .02, lit(CARD, .7))], cup, sides=8, smooth=False)
lid = box + turn @ Vector((0, .05, -.06))
sheet.box((.22, .1, .012), lid, lit(CARD, 1.05), turn @ Matrix.Rotation(-.35, 4, "X"), bevel=.003)

sheet.export()
