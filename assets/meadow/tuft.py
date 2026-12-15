from kit import GOLDEN, Detail, heading, lit, mix, rgb

# A clump of meadow grass: curved, tapering blades, the inner ones tall and upright and the outer ones short and
# arching away, dark at the foot and here and there a blade gone to straw at its tip.
BLADE = rgb(0xd8e6c2)
STRAW = rgb(0xf0e6b8)

tuft = Detail(445)
pick = tuft.random
count = 7
for k in range(count):
    inner = 1 - k / (count - 1)
    out = heading(k * GOLDEN + pick.uniform(-.3, .3))
    color = tuft.tone(BLADE, .08)
    tip = mix(lit(color, 1.12), STRAW, .55) if pick.random() < .3 else lit(color, 1.1)
    tuft.blade(out * (.03 + .1 * (1 - inner)), out, (.85 + .65 * inner) * pick.uniform(.9, 1.08), .22 - .05 * inner,
               .25 + .6 * (1 - inner), color, tip, twist=pick.uniform(-.6, .6))

tuft.export()
