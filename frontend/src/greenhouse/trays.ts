import * as THREE from 'three'
import type { Category, Sowing, Tray } from '../api/types'
import { buildingAsset } from '../farm/buildingModels'
import { part, tinted } from '../farm/farmModels'

// A tray as it is drawn: the cells it is cut into, in rows of `columns`, and what is sown in them.
export type TrayLook = Pick<Tray, 'slot'> & {
  cells: number
  columns: number
  sowings: Pick<Sowing, 'first_cell' | 'cells' | 'phase' | 'growth' | 'category'>[]
}

// A standard tray's footprint, in tiles, across its columns and along its rows.
export const TRAY = { across: 0.84, deep: 0.46, tall: 0.06 }
const PLASTIC = 0x2f3331
const SOIL = 0x4a3426
const LABEL = 0xf1ece0
const SOWN = 0x8a6a45
const SEED_LEAF = 0xaed67a
const LEAF: Record<Category, number> = {
  leafy_herb: 0x86c25c,
  fruiting: 0x6aa84c,
  flowering: 0x79b655,
  succulent: 0x93b870,
  shrub: 0x65984c,
  generic: 0x74ad52,
}

// A plain painted box, centred at x, y, z: the trays' many small parts stay a dozen triangles each.
export function box(
  parent: THREE.Object3D,
  material: THREE.Material,
  color: number,
  [w, h, d]: [number, number, number],
  [x, y, z]: [number, number, number],
  shadow = true,
) {
  const geometry = tinted(`tray-box-${w}-${h}-${d}`, color, () => new THREE.BoxGeometry(w, h, d))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// One cell's seedling at its stage, filling more of its cell as it grows: a pair of seed leaves on a short stem once
// up, true leaves crossing them as it grows, and a second, taller pair when it is ready to pot up.
function seedling(parent: THREE.Object3D, material: THREE.Material, sown: TrayLook['sowings'][number], x: number, z: number, k: number) {
  if (sown.phase === 'sown') return
  const grown = sown.phase === 'ready' ? 1 : Math.max(0.15, sown.growth)
  const tall = 0.03 + 0.09 * grown
  const holder = new THREE.Group()
  holder.position.set(x, 0, z)
  holder.rotation.y = k * 1.7
  box(holder, material, LEAF[sown.category], [0.012, tall, 0.012], [0, tall / 2, 0], false)
  for (const side of [-1, 1]) box(holder, material, SEED_LEAF, [0.055, 0.008, 0.03], [side * 0.03, tall, 0], false).rotation.z = side * 0.35
  const pairs = grown > 0.75 ? 2 : grown > 0.35 ? 1 : 0
  for (let pair = 0; pair < pairs; pair++) {
    const size = (0.7 + 0.7 * grown) * (pair ? 0.8 : 1)
    const leaves = new THREE.Group()
    leaves.position.y = tall * (pair ? 1.15 : 0.85)
    leaves.rotation.y = pair * 0.8
    for (const side of [-1, 1])
      box(leaves, material, LEAF[sown.category], [0.035 * size, 0.008, 0.06 * size], [0, 0, side * 0.032 * size], false).rotation.x = -side * 0.45
    holder.add(leaves)
  }
  parent.add(holder)
}

// A seed tray of `cells`, its footprint centred at x, y, z and turned `turn`: dark plastic, dark soil in an empty cell
// and fresh, paler compost in a sown one, a white label at the start of each sowing, and a seedling in each cell of
// seeds that are up. The tray itself is the greenhouse file's authored `Tray`, built here only while it cannot be had.
export function seedTray(parent: THREE.Object3D, material: THREE.Material, tray: TrayLook, [x, y, z]: [number, number, number], turn = 0) {
  const holder = Object.assign(new THREE.Group(), { name: 'seed-tray' })
  holder.position.set(x, y, z)
  holder.rotation.y = turn
  const rows = Math.ceil(tray.cells / tray.columns)
  const cell = { across: TRAY.across / tray.columns, deep: TRAY.deep / rows }
  const authored = buildingAsset('greenhouse')?.parts.get('Tray')
  if (authored) part(holder, authored, material)
  else {
    box(holder, material, PLASTIC, [TRAY.across + 0.02, TRAY.tall, TRAY.deep + 0.02], [0, TRAY.tall / 2, 0])
    box(holder, material, SOIL, [TRAY.across - 0.02, 0.004, TRAY.deep - 0.02], [0, TRAY.tall + 0.002, 0], false)
    for (let c = 1; c < tray.columns; c++)
      box(holder, material, PLASTIC, [0.008, 0.012, TRAY.deep], [-TRAY.across / 2 + c * cell.across, TRAY.tall + 0.004, 0], false)
    for (let r = 1; r < rows; r++)
      box(holder, material, PLASTIC, [TRAY.across, 0.012, 0.008], [0, TRAY.tall + 0.004, -TRAY.deep / 2 + r * cell.deep], false)
  }
  const centre = (at: number) => ({
    x: -TRAY.across / 2 + ((at % tray.columns) + 0.5) * cell.across,
    z: -TRAY.deep / 2 + (Math.floor(at / tray.columns) + 0.5) * cell.deep,
  })
  const soil = new THREE.Group()
  soil.position.y = TRAY.tall
  for (const sown of tray.sowings) {
    const first = centre(sown.first_cell)
    box(soil, material, LABEL, [0.012, 0.07, 0.03], [first.x - cell.across * 0.32, 0.03, first.z - cell.deep * 0.3], false)
    for (let at = sown.first_cell; at < sown.first_cell + sown.cells; at++) {
      const { x: cx, z: cz } = centre(at)
      box(soil, material, SOWN, [cell.across - 0.016, 0.004, cell.deep - 0.016], [cx, 0.004, cz], false)
      seedling(soil, material, sown, cx, cz, at)
    }
  }
  holder.add(soil)
  parent.add(holder)
  return holder
}
