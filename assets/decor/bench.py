from mathutils import Matrix, Vector

from kit import IRON, Piece, lit, rgb

# A slatted garden bench facing the camera: a dark frame of legs, rails and arms, a seat of three planks and a back of
# two, all nailed through, its back leaning a little.
SLAT = rgb(0xb07c4f)
FRAME = rgb(0x5e3d22)
SEAT, BACK_Z = .4, -.2

bench = Piece(307)
pick = bench.random
lean = Matrix.Rotation(-.12, 4, "X")

for x in (-.41, .41):
    bench.board((.06, .58, .06), (x, .29, .13), FRAME, bevel=.012, skip=("-y",), wobble=.01)
    bench.beam((x, 0, BACK_Z), (x, .8, BACK_Z - .06), (.06, .06), FRAME, bevel=.012, wobble=.008)
    bench.board((.06, .05, .4), (x, SEAT - .045, -.03), FRAME, bevel=.01, wobble=.006)
    bench.board((.05, .045, .38), (x, .12, -.03), lit(FRAME, .9), bevel=.01, wobble=.006)
    bench.board((.08, .035, .44), (x, .6, -.025), lit(FRAME, 1.1), bevel=.012, wobble=.006, shade=(.85, 1.12))
bench.board((.82, .05, .04), (0, .14, BACK_Z + .01), lit(FRAME, .9), bevel=.01, wobble=.004)

for k in range(3):
    z = -.12 + k * .12
    bench.board((.92, .045, .105), (0, SEAT, z), SLAT, bevel=.012, wobble=.006, shade=(.78, 1.1))
    for x in (-.41, .41):
        bench.nail((x, SEAT + .024, z + pick.uniform(-.02, .02)), (0, 1, 0), .008, IRON)
for k, y in enumerate((.6, .74)):
    at = Vector((0, y, BACK_Z - .015 - (y - SEAT) * .12))
    bench.board((.86, .1, .035), at, SLAT, lean, bevel=.01, wobble=.006, shade=(.8, 1.08))
    for x in (-.41, .41):
        bench.nail(at + Vector((x, 0, .02)), (0, .12, 1), .008, IRON)

bench.export()
