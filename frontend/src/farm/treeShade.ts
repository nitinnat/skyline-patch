import type { FarmOut } from '../api/types'
import type { FarmPlan } from './farmPlan'
import { HERO_TALL, TILT } from './follow'
import { blockedTiles, pointOf, reachable } from './grid'
import { variantOf } from './woods'

// Each authored variant's crown as the camera sees it, per unit of the tree's scale: its reach from the trunk and the
// height of its top, in its fullest look.
const BROADLEAF = [
  { reach: 1.5, top: 4 },
  { reach: 1.1, top: 4.5 },
  { reach: 1.6, top: 3.6 },
]
const CONIFER = [
  { reach: 1.1, top: 3.6 },
  { reach: 1.2, top: 3 },
  { reach: 1, top: 4.3 },
]
const FRUIT = { reach: 1.4, top: 2.8 }
// The height up to which the gardener must show: his shoulders.
const SHOULDERS = HERO_TALL * 0.75
// A tree is stretched up to this much past its scale, wider and taller (woods.ts).
const STRETCH = 1.1

// The tiles where a tree on the map or in the woods round it would hide the gardener from the camera, which looks
// north and down at TILT: under its crown, or north of it so near that the crown stands between him and the camera.
export function shadedTiles({ trees, woods, scenery }: Pick<FarmPlan, 'trees' | 'woods' | 'scenery'>) {
  const shaded = new Set<string>()
  const crowns = [
    ...[...trees, ...woods].map((tree) => {
      const kind = tree.pine ? CONIFER : BROADLEAF
      return { x: tree.x, z: tree.z, ...kind[variantOf(tree, kind.length)], scale: tree.scale * STRETCH }
    }),
    ...scenery.o.map(({ x, y }) => ({ x: x + 0.5, z: y + 0.5, ...FRUIT, scale: 1 })),
  ]
  for (const { x, z, reach, top, scale } of crowns) {
    const [r, tall] = [reach * scale, top * scale]
    const behind = Math.max(0, tall - SHOULDERS) * Math.tan(TILT)
    for (let ty = Math.floor(z - r - behind); ty < z + r; ty++)
      for (let tx = Math.floor(x - r); tx < x + r; tx++) {
        const near = Math.max(0, z - r - (ty + 0.5))
        if (Math.abs(x - tx - 0.5) < r && z + r > ty + 0.5 && SHOULDERS + near / Math.tan(TILT) < tall)
          shaded.add(`${tx},${ty}`)
      }
  }
  return shaded
}

// Where the gardener may not stand, what blocks the grid and where the trees would hide him, and the ground he can
// reach from the spawn round whatever stands on it, where anything may be placed. The stakes of land for sale stand in
// the gaps of the tree line and stay open: he must reach them to buy it.
export function walkMap(farm: FarmOut, plan: FarmPlan) {
  const shaded = shadedTiles(plan)
  for (const { stake } of farm.land) if (stake) shaded.delete(`${stake[0]},${stake[1]}`)
  const bare = new Set([...blockedTiles({ ...farm, pots: [], decorations: [] }), ...shaded])
  return {
    blocked: new Set([...blockedTiles(farm), ...shaded]),
    ground: reachable(farm, bare, pointOf(farm.layout.spawn)),
  }
}

// The south edge of the ground he can reach, column by column: 0 where a column has none.
export function walkSouth(farm: FarmOut, ground: Set<string>) {
  return Array.from(
    { length: farm.layout.width },
    (_, x) => farm.layout.rows.map((_, y) => ground.has(`${x},${y}`)).lastIndexOf(true) + 1,
  )
}
