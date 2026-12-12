from kit import GOLDEN, UP, Detail, across, heading, lit, rgb

# Grass gone to seed on the land for sale: a loose clump of long arching blades with two stalks standing above it,
# each topped by a slender seed head of two crossed spikelets.
BLADE = rgb(0xd8e6c2)
STALK = rgb(0xe8e2c0)
SEED = rgb(0xf4ead0)
SPIKE = ((0, -.06, .85), (.4, -.2, 1), (1, 0, 1.1), (.4, .2, 1))

tall = Detail(4451)
pick = tall.random
for k in range(6):
    inner = 1 - k / 5
    out = heading(k * GOLDEN + pick.uniform(-.3, .3))
    color = tall.tone(BLADE, .08)
    tall.blade(out * (.04 + .1 * (1 - inner)), out, (1.15 + .45 * inner) * pick.uniform(.9, 1.08), .26 - .05 * inner,
               .15 + .4 * (1 - inner), color, lit(color, 1.12), twist=pick.uniform(-.6, .6))
for k in range(2):
    out = heading(k * 3.3 + pick.uniform(-.4, .4))
    lean = out * pick.uniform(.12, .22)
    top = (UP + lean).normalized() * pick.uniform(1.65, 1.95)
    tall.stalk([out * .02, top], .07, STALK, out)
    axis = (UP + lean * 1.8).normalized()
    for i in range(2):
        side = heading(i * 1.57 + k)
        tall.fan(top - axis * .05, axis, across(side), .55, SPIKE, (.4, 0, 1.05), lit(SEED, pick.uniform(.92, 1.02)))

tall.export()
