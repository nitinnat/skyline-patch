import type { FarmOut } from '../api/types'
import type { FarmPlan } from './farmPlan'
import { HERO_TALL, TILT } from './follow'
import { blockedTiles } from './grid'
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

// Where the gardener may not stand: what blocks the grid, and where the trees would hide him, but for the stakes of
// land for sale, which stand in the gaps of the tree line and which he must reach to buy it.
export function walkBlocked(farm: FarmOut, plan: FarmPlan) {
  const shaded = shadedTiles(plan)
  for (const { stake } of farm.land) if (stake) shaded.delete(`${stake[0]},${stake[1]}`)
  return new Set([...blockedTiles(farm), ...shaded])
}

// The south edge of the ground the gardener can stand on, column by column.
export function walkSouth(farm: FarmOut, blocked: Set<string>) {
  return Array.from({ length: farm.layout.width }, (_, x) => {
    const open = farm.layout.rows.map((_, y) => !blocked.has(`${x},${y}`))
    return open.lastIndexOf(true) + 1
  })
}
