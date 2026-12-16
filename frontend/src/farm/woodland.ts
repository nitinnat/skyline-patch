import * as THREE from 'three'
import type { AutumnColour, FarmOut, PlotFuture, Shrub, ShrubForm, Tiles } from '../api/types'
import { type SeasonMix, SEASONS } from '../world/season'
import { hash, rng } from '../world/plants/kit'
import type { Point } from './grid'
import { openGround, valueNoise } from './meadow'
import { farTwin, shadowTwin } from './slim'
import { treeKey, type TreeLook, treeModels } from './treeModels'
import { treeMaterial } from './woods'

export type ShrubLook = TreeLook<'native_shrub'>

// The authored form each native is drawn in, as the variant of `assets/trees/native_shrub.py` it is.
const VARIANT: Record<ShrubForm, number> = { serviceberry: 0, dogwood: 1, redbud: 2, elder: 3, beautyberry: 4, sumac: 5 }
const SMALL_TREES: ShrubForm[] = ['serviceberry', 'dogwood', 'redbud']

// A native in `month`: hung with fruit through its fruiting months, in flower through the rest of its bloom months, in
// leaf between them, and bare once the farm's own trees are, unless it is evergreen. One whose flowers open on bare
// twigs, as a redbud's do, flowers through the winter look too.
export function shrubLook({ bloom, fruit, evergreen }: Pick<Shrub, 'bloom' | 'fruit' | 'evergreen'>, month: number, mix: SeasonMix): ShrubLook {
  if (fruit.includes(month)) return evergreen || mix.winter < 0.5 ? 'fruit' : 'bare'
  if (bloom.includes(month)) return 'bloom'
  return !evergreen && mix.winter >= 0.5 ? 'bare' : 'leaf'
}

const GREEN = 0x4f8f43
export const AUTUMN: Record<AutumnColour, number> = { red: 0xb8452c, orange: 0xc7782a, yellow: 0xc9a43a, purple: 0x7e3a4a }
// The dull fading of a native whose autumn colour no source names.
const FADING = 0x9a8a4a

// The leaves' tint: the season's green, turning to the native's own autumn colour as the farm's autumn comes on; an
// evergreen keeps its green.
export function leafTint({ autumn, evergreen }: Pick<Shrub, 'autumn' | 'evergreen'>, mix: SeasonMix, target: THREE.Color) {
  const fall = evergreen ? GREEN : autumn ? AUTUMN[autumn] : FADING
  const leaf = { spring: 0x6fae50, summer: GREEN, autumn: fall, winter: 0x5d7a5a }
  const each = new THREE.Color()
  target.setRGB(0, 0, 0)
  for (const season of SEASONS) target.add(each.setHex(leaf[season]).multiplyScalar(mix[season]))
  return target
}

export interface Planting extends Point {
  shrub: Shrub
  turn: number
  scale: number
}

// How many tiles in from the farm's tree line the woodland reaches, and how thickly it stands at the line.
const DEPTH = 6
const FULL = 0.62

// A woodland edge on a plot's open ground: small trees thickest along the farm's border trees, shrubs grading out from
// them into open grass, each native in drifts of its own kind.
export function woodlandPlan(farm: FarmOut, rect: Tiles, shrubs: Shrub[]): Planting[] {
  const { width, height } = farm.layout
  const trees = shrubs.filter(({ form }) => SMALL_TREES.includes(form))
  const bushes = shrubs.filter(({ form }) => !SMALL_TREES.includes(form))
  const plan: Planting[] = []
  for (let y = rect.y; y < rect.y + rect.h; y++)
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const line = Math.min(x - 2, width - 3 - x, y - 2, height - 3 - y)
      const random = rng(hash(`woodland:${x},${y}`))
      if (line >= DEPTH || random() > FULL * (1 - line / DEPTH) || !openGround(farm, { x, y })) continue
      const pool = (line < 2 ? trees : bushes).length ? (line < 2 ? trees : bushes) : shrubs
      const drift = valueNoise(x / 4 + 23, y / 4 + 61)
      plan.push({
        shrub: pool[Math.min(pool.length - 1, Math.floor(drift * pool.length))],
        x: x + 0.3 + random() * 0.4,
        y: y + 0.3 + random() * 0.4,
        turn: random() * Math.PI * 2,
        scale: (line < 2 ? 0.85 : 0.75) + random() * 0.25,
      })
    }
  return plan
}

const woodlands = (farm: FarmOut, plots: PlotFuture[], shrubs: Shrub[]) =>
  plots.flatMap(({ plot_key, future }) => {
    const plot = farm.land.find(({ key, owned }) => key === plot_key && owned)
    return plot && future === 'woodland' ? woodlandPlan(farm, plot.rect, shrubs).map((planting) => ({ ...planting, plot: plot.name })) : []
  })

// Each native on his woodland edges where it stands, named for its plot: "Woodland edge (North field)"; given the
// season, only those not standing bare.
export const woodlandHosts = (farm: FarmOut, plots: PlotFuture[], shrubs: Shrub[], today: string, mix?: SeasonMix) =>
  woodlands(farm, plots, shrubs).flatMap(({ shrub, x, y, scale, plot }) =>
    mix && shrubLook(shrub, Number(today.slice(5, 7)), mix) === 'bare'
      ? []
      : [{ latin: shrub.latin, plant: `Woodland edge (${plot})`, at: { x, y: 0.9 * scale, z: y } }],
  )

// The woodland edges of every plot he chose one for, each native in its look of the month and its leaves in the
// season's colour, drawn from the authored shrubs with their shadows and far versions. Nothing is drawn while the
// shrubs' file cannot be had.
export function buildWoodland(farm: FarmOut, plots: PlotFuture[], shrubs: Shrub[], today: string, mix: SeasonMix) {
  const group = Object.assign(new THREE.Group(), { name: 'woodland' })
  const models = treeModels()
  const month = Number(today.slice(5, 7))
  const plan = woodlands(farm, plots, shrubs)
  if (!models || !plan.length) return { group, plan, dispose: () => undefined }
  const material = treeMaterial()
  const stands = new Map<string, Planting[]>()
  for (const planting of plan) {
    const key = treeKey('native_shrub', VARIANT[planting.shrub.form], shrubLook(planting.shrub, month, mix))
    stands.set(key, [...(stands.get(key) ?? []), planting])
  }
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const at = new THREE.Vector3()
  const size = new THREE.Vector3()
  const tint = new THREE.Color()
  const meshes = [...stands].flatMap(([key, standing]) => {
    const [geometry, coarse] = [models.get(key), models.get(`${key}-light`)]
    if (!geometry || !coarse) return []
    const mesh = new THREE.InstancedMesh(geometry, material, standing.length)
    mesh.name = `woodland-${key}`
    mesh.receiveShadow = true
    standing.forEach(({ shrub, x, y, turn: angle, scale }, i) => {
      mesh.setMatrixAt(i, matrix.compose(at.set(x, 0, y), turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, angle), size.setScalar(scale)))
      mesh.setColorAt(i, leafTint(shrub, mix, tint).multiplyScalar(0.92 + 0.16 * valueNoise(x * 3, y * 3)))
    })
    group.add(mesh, shadowTwin(mesh, coarse), farTwin(mesh, coarse))
    return [mesh]
  })
  return {
    group,
    plan,
    dispose: () => {
      meshes.forEach((mesh) => mesh.dispose())
      material.dispose()
    },
  }
}
