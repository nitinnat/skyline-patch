from math import cos, sin, tau

from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, mix, rgb

# The Seed Keeper landmark: a small elm seed chest on a stone flag, its lid propped open on a brass stay to show paper
# packets filed in rows, with a stoneware crock of dried poppy heads and a bundle of seed heads tied with twine beside.
ELM = rgb(0x9a6e48)
DARK = rgb(0x5e412a)
BRASS = rgb(0xb8913c)
FLAG = rgb(0xa49c8e)
PAPER = [rgb(c) for c in (0xe9dcc0, 0xd9c7a0, 0xf0e6d0, 0xcdb88e)]
INK = [rgb(c) for c in (0x6a8a4a, 0xb0563a, 0x4a6a9a, 0xc99a2a)]
CROCK = (rgb(0x8a6a4a), rgb(0xcdbfa4))
POD = (rgb(0x9c9a6a), rgb(0xbdb88a))
TWINE = rgb(0xc9b07a)
W, D, H = .46, .3, .2

chest = Piece(57522)
pick = chest.random

# Flagstones laid with grass between them, each its own size, tone and slight turn.
for x, z, w, d in ((-.2, -.12, .42, .3), (-.2, .2, .36, .22), (.2, -.18, .3, .24), (.22, .14, .3, .3), (.02, .38, .22, .14)):
    tone = mix(FLAG, rgb(0x7f8a5e), pick.uniform(0, .2))
    chest.box((w, .04, d), (x, .02, z), tone, Matrix.Rotation(pick.uniform(-.12, .12), 4, "Y"), bevel=.012, shade=(.7, 1.08), spread=.08)
base = Vector((-.12, .05, -.06))
for z in (-1, 1):
    chest.board((W, H, .03), base + Vector((0, H / 2, z * (D / 2 - .015))), ELM, bevel=.006, wobble=.004, shade=(.75, 1.05))
for x in (-1, 1):
    chest.board((.03, H, D - .06), base + Vector((x * (W / 2 - .015), H / 2, 0)), ELM, bevel=.006, wobble=.004, shade=(.75, 1.05))
chest.box((W - .06, .012, D - .06), base + Vector((0, .02, 0)), DARK, spread=0)
for x in (-W / 2 + .04, W / 2 - .04):
    chest.box((.05, .03, D + .01), base + Vector((x, .015, 0)), DARK, bevel=.006)
chest.box((.06, .04, .012), base + Vector((0, H - .04, D / 2 + .002)), BRASS, bevel=.004, shade=(.8, 1.2))

# Packets filed upright in three rows, each a paper slip with a printed band, a few standing proud.
for row, z in enumerate((-.08, 0, .08)):
    for k in range(7):
        x = -W / 2 + .06 + k * (W - .12) / 6
        rise = pick.uniform(.12, .17) + (.03 if (row + k) % 5 == 0 else 0)
        tilt = Matrix.Rotation(pick.uniform(-.08, .08), 4, "Z")
        paper = pick.choice(PAPER)
        chest.box((.055, rise, .008), base + Vector((x, .03 + rise / 2, z)), paper, tilt, shade=(.8, 1.05), spread=.03)
        chest.box((.045, .03, .009), base + Vector((x, .03 + rise * .72, z)), pick.choice(INK), tilt, spread=.04)

# The lid, hinged at the back and propped open past upright on its stay.
hinge = base + Vector((0, H, -D / 2))
lean = Matrix.Rotation(-1.9, 4, "X")
chest.box((W + .02, .03, D + .01), hinge + lean @ Vector((0, .015, D / 2)), lit(ELM, 1.05), lean, bevel=.008, shade=(.85, 1.05))
chest.tube([base + Vector((W / 2 - .02, H - .02, -D / 2 + .04)), hinge + lean @ Vector((W / 2 - .02, .0, D * .45))], [.005, .005], BRASS, sides=4)
for x in (-.14, .14):
    chest.box((.05, .02, .02), hinge + Vector((x, 0, -.012)), IRON, bevel=.004)

# The crock of poppy heads, and a bundle of seed heads lying by it.
crock = Vector((.24, .05, .16))
chest.lathe([(.06, 0, lit(CROCK[0], .7)), (.075, .06, CROCK[0]), (.07, .14, mix(*CROCK, .5)), (.058, .16, CROCK[1]),
             (.062, .17, CROCK[1]), (.05, .165, lit(CROCK[0], .5))], crock, sides=12)
for k in range(5):
    a = tau * k / 5
    tip = crock + Vector((.06 * cos(a), pick.uniform(.32, .4), .05 * sin(a)))
    chest.tube([crock + Vector((.012 * cos(a), .1, .012 * sin(a))), tip], [.004, .003], POD[0], sides=4)
    chest.lathe([(.006, -.01, POD[0]), (.022, .01, POD[1]), (.02, .03, lit(POD[1], 1.05)), (.012, .036, lit(POD[0], .8)),
                 (.02, .042, lit(POD[0], .9)), (.004, .046, POD[0])], tip, sides=8)
bundle = Vector((.24, .07, -.16))
for k in range(9):
    end = bundle + Vector((-.2 + pick.uniform(-.02, .02), .005 * k, pick.uniform(-.04, .04)))
    chest.tube([bundle + Vector((.08, 0, pick.uniform(-.01, .01))), end], [.004, .003], POD[0], sides=4, flat=Vector((0, 0, 1)))
    chest.blob(end + Vector((-.015, 0, 0)), (.025, .014, .014), mix(*POD, pick.random()), sides=6, rings=2, lumps=.2)
chest.band([(.02, -.01, TWINE), (.022, 0, lit(TWINE, 1.1)), (.02, .01, TWINE)], bundle + Vector((.02, .02, 0)), sides=6, smooth=False)

chest.export()
