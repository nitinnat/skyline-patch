import type { FarmOut } from '../api/types'
import type { FarmPlan } from './farmPlan'
import { HERO_TALL, TILT } from './follow'
import { blockedTiles, pointOf, reachable } from './grid'
import { LEAN, variantOf } from './woods'

// Each authored variant's crown, per unit of the tree's scale: its reach from the trunk and the height of its top, the
// most of any of its looks, full or light (assets/trees prints both as it builds).
export const CROWNS = {
  broadleaf: [
    { reach: 1.4, top: 3.7 },
    { reach: 1.25, top: 4.35 },
    { reach: 1.5, top: 3 },
  ],
  conifer: [
    { reach: 1.25, top: 3.8 },
    { reach: 1.25, top: 3.1 },
    { reach: 1.1, top: 4.45 },
  ],
  fruit_tree: [
    { reach: 1.55, top: 2.4 },
    { reach: 1.45, top: 2.35 },
  ],
}
// The height up to which the gardener must show: his shoulders.
const SHOULDERS = HERO_TALL * 0.75
// A tree is stretched up to this much past its scale, wider and taller, and leans up to LEAN (woods.ts).
const STRETCH = 1.1

// The tiles where a tree on the map or in the woods round it would hide the gardener from the camera, which looks
// north and down at TILT: under its crown, or north of it so near that the crown stands between him and the camera.
export function shadedTiles({ trees, woods, scenery }: Pick<FarmPlan, 'trees' | 'woods' | 'scenery'>) {
  const shaded = new Set<string>()
  const crowns = [
    ...[...trees, ...woods].map((tree) => {
      const kind = tree.pine ? CROWNS.conifer : CROWNS.broadleaf
      const { reach, top } = kind[variantOf(tree, kind.length)]
      return { x: tree.x, z: tree.z, reach: reach + top * Math.sin(LEAN), top, scale: tree.scale * STRETCH }
    }),
    ...scenery.o.map(({ x, y }) => ({ x: x + 0.5, z: y + 0.5, ...CROWNS.fruit_tree[variantOf({ x, z: y }, 2)], scale: 1 })),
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
