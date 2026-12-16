from mathutils import Matrix, Vector

from kit import Plot, decor

# The lookout bench at the end of a meadow's mown trail, facing the camera with its back to the trail: a thick seat
# split from one log on two pairs of stout round legs, a back of two weathered boards on posts leaning back a little,
# and a wide flat arm on each end. Sized for the gardener to sit on: the seat stands as high as his knees.
OAK = decor.rgb(0x9c7b58)
GREY = decor.rgb(0x8a7d6c)
BARK = decor.rgb(0x5a4330)
IRON = decor.IRON
SEAT, DEPTH, WIDE = .56, .44, 1.02
BACK_Z = -DEPTH / 2 + .03

bench = Plot(627)
pick = bench.random
lean = Matrix.Rotation(-.16, 4, "X")

for x in (-.4, .4):
    for z in (-.13, .15):
        top = SEAT - .05
        bench.band([(.05, 0, decor.lit(BARK, .8)), (.048, .06, BARK), (.044, top, decor.lit(BARK, 1.08))],
                   (x + pick.uniform(-.01, .01), 0, z), sides=9, cap=True)
    bench.beam((x, .18, -.15), (x, .18, .17), (.05, .05), decor.lit(BARK, .9), bevel=.012, wobble=.01)
    bench.beam((x, SEAT - .03, BACK_Z), (x, SEAT + .52, BACK_Z - .1), (.07, .06), GREY, bevel=.015, wobble=.008)
    bench.board((.09, .045, DEPTH - .06), (x * 1.08, SEAT + .22, -.01), OAK, bevel=.016, wobble=.006, shade=(.85, 1.12))
    bench.beam((x * 1.08, SEAT + .03, .16), (x * 1.08, SEAT + .2, .16), (.045, .045), GREY, bevel=.01, wobble=.008)

for k, z in enumerate((-.13, .01, .15)):
    bench.board((WIDE, .07, .14), (0, SEAT - .02, z), OAK if k != 1 else decor.lit(OAK, .94), bevel=.022, wobble=.006,
                shade=(.7, 1.12), spread=.05)
    for x in (-.4, .4):
        bench.nail((x, SEAT + .016, z + pick.uniform(-.02, .02)), (0, 1, 0), .011, IRON)
for y in (SEAT + .26, SEAT + .44):
    at = Vector((0, y, BACK_Z - .02 - (y - SEAT) * .17))
    bench.board((WIDE - .06, .13, .04), at, decor.lit(GREY, 1.06), lean, bevel=.014, wobble=.006, shade=(.8, 1.1))
    for x in (-.4, .4):
        bench.nail(at + Vector((x, 0, .022)), (0, .16, 1), .011, IRON)

bench.export()
