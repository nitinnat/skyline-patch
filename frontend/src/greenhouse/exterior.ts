import * as THREE from 'three'
import type { Building, FarmOut, Greenhouse } from '../api/types'
import { buildingAsset, type BuildingAsset, PAINTED } from '../farm/buildingModels'
import { ball, disposeOwned, type Glow, merged, part } from '../farm/farmModels'
import { shadowChild } from '../farm/slim'
import { greenhouseGlass } from './glass'
import { glasshouse } from './glasshouse'
import { box, seedTray } from './trays'

const BRICK = 0xa86a4f
const STONE = 0x9c958a
const GRAVEL = 0xb9ab95
const WOOD = 0xa07a52
const PLINTH = 0.14
const KNEE = 0.45
const EAVE = 1.9
const RIDGE = 2.7
const BENCH_TOP = 0.72
const DOOR = 0.84
const LAMPS = [-0.8, 0.8]
// Trays are drawn a little smaller outside, where four must fit along the back bench.
const TRAY_SCALE = 0.9

// Where each bench slot holds its tray, from the middle of the floor: four along the back, two down each side.
const SLOTS = (w: number, d: number) => [
  ...[-1.5, -0.5, 0.5, 1.5].map((k) => ({ x: k * 0.85, z: -d / 2 + 0.3, turn: 0 })),
  ...[-1, 1].flatMap((side) => [-0.3, 0.5].map((z) => ({ x: side * (w / 2 - 0.3), z, turn: Math.PI / 2 }))),
]

// What lights the greenhouse from dusk: the pendant bulbs, and the soft pool each throws on the gravel.
export interface Lamps {
  bulb: THREE.Material
  pool: THREE.MeshStandardMaterial
}

// A soft round pool of light, brightest in the middle, in the colour channels so it adds light where it falls.
function poolTexture() {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const d = Math.hypot((i % size) / (size - 1) - 0.5, Math.floor(i / size) / (size - 1) - 0.5) * 2
    const light = Math.round(255 * Math.max(0, 1 - d) ** 2)
    data.set([light, light, light, 255], i * 4)
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function greenhouseLamps(glow: Glow): Lamps {
  const pool = Object.assign(glow.material(0x000000, 0xffe2bd, 0.55), {
    emissiveMap: poolTexture(),
    roughness: 1,
    envMapIntensity: 0,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  return { bulb: glow.bulb, pool }
}

type Trays = Pick<Greenhouse, 'trays' | 'cells' | 'columns'>

// The span of a greenhouse's glass walls on the plot `building`, and its door from the middle of the plot.
const plan = ({ x, w, h, door }: Building) => ({ W: w - 0.4, D: h - 0.5, doorX: door[0] + 0.5 - (x + w / 2) })

// The seed trays on the benches at their real stages, and the pendant bulbs, each throwing a warm pool on the gravel.
function furnish(group: THREE.Group, material: THREE.Material, building: Building, greenhouse: Trays, lamps: Lamps) {
  const { W, D } = plan(building)
  const slots = SLOTS(W, D)
  for (const tray of greenhouse.trays) {
    const slot = slots[tray.slot]
    if (!slot) continue
    const look = { slot: tray.slot, cells: greenhouse.cells, columns: greenhouse.columns, sowings: tray.sowings }
    seedTray(group, material, look, [slot.x, BENCH_TOP + 0.025, slot.z], slot.turn).scale.setScalar(TRAY_SCALE)
  }
  for (const bx of LAMPS) {
    part(group, ball(0.07), lamps.bulb, bx, 2.25, 0, false)
    part(group, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), lamps.pool, bx, PLINTH + 0.025, 0.1, false)
  }
}

// The authored greenhouse: its walls, frame and benches with the trays on them painted as one mesh cast from its plain
// hull, and its glass.
function authored({ body, shadow, parts }: BuildingAsset, building: Building, greenhouse: Trays, lamps: Lamps) {
  const solid = new THREE.Group()
  solid.add(new THREE.Mesh(body, PAINTED))
  furnish(solid, PAINTED, building, greenhouse, lamps)
  solid.traverse((child) => (child.castShadow = false))
  const model = merged(solid)
  const [painted] = model.children
  if (painted instanceof THREE.Mesh) shadowChild(painted, shadow)
  const glass = new THREE.Mesh(parts.get('Glass'), greenhouseGlass(KNEE, 0.14))
  glass.receiveShadow = true
  model.add(glass)
  return model
}

// A glass greenhouse on its plot: a stone plinth and a brick knee wall under a white-painted frame, glazed all round
// and over a crested ridge, so the benches and the seed trays on them show through at their real stages. The glass
// silvers where it is seen edge on and mists near its foot. Pendant lamps light it from dusk, each throwing a warm
// pool on the gravel. It is authored, and built in code only while the authored file cannot be had.
export function greenhouseModel(building: Building, greenhouse: Trays, lamps: Lamps) {
  const asset = buildingAsset('greenhouse')
  const model = asset ? authored(asset, building, greenhouse, lamps) : built(building, greenhouse, lamps)
  model.traverse((child) => (child.name = 'greenhouse'))
  model.position.set(building.x + building.w / 2, 0, building.y + building.h / 2)
  model.userData.tile = { x: building.x, y: building.y }
  return model
}

function built(building: Building, greenhouse: Trays, lamps: Lamps) {
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
  const glass = greenhouseGlass(KNEE, 0.14)
  const { W, D, doorX } = plan(building)
  const solid = new THREE.Group()
  const panes = new THREE.Group()
  box(solid, matte, STONE, [W + 0.22, PLINTH, D + 0.22], [0, PLINTH / 2, 0])
  box(solid, matte, GRAVEL, [W - 0.1, 0.02, D - 0.1], [0, PLINTH + 0.01, 0], false)
  const knee = (from: number, to: number, z: number) => box(solid, matte, BRICK, [to - from, KNEE - PLINTH, 0.12], [(from + to) / 2, (KNEE + PLINTH) / 2, z])
  knee(-W / 2, doorX - DOOR / 2, D / 2)
  knee(doorX + DOOR / 2, W / 2, D / 2)
  knee(-W / 2, W / 2, -D / 2)
  for (const side of [-1, 1]) box(solid, matte, BRICK, [0.12, KNEE - PLINTH, D], [side * (W / 2), (KNEE + PLINTH) / 2, 0])
  box(solid, matte, STONE, [DOOR + 0.1, 0.07, 0.34], [doorX, 0.035, D / 2 + 0.24])
  glasshouse(solid, panes, matte, glass, { w: W, d: D, knee: KNEE, eave: EAVE, ridge: RIDGE, wall: 0.12, doorX, door: DOOR, doorTop: 1.75, floor: PLINTH })
  box(solid, matte, WOOD, [W - 0.2, 0.05, 0.5], [0, BENCH_TOP, -D / 2 + 0.3])
  for (const side of [-1, 1]) box(solid, matte, WOOD, [0.5, 0.05, 1.7], [side * (W / 2 - 0.3), BENCH_TOP, 0.1])
  for (const [bx, bz] of [[-W / 2 + 0.15, -D / 2 + 0.1], [W / 2 - 0.15, -D / 2 + 0.1], [-W / 2 + 0.15, 0.9], [W / 2 - 0.15, 0.9]] as const)
    box(solid, matte, WOOD, [0.05, BENCH_TOP, 0.05], [bx, BENCH_TOP / 2, bz])
  for (const bx of LAMPS) box(solid, matte, 0x3c3834, [0.01, RIDGE - 2.3, 0.01], [bx, (RIDGE + 2.3) / 2, 0], false)
  furnish(solid, matte, building, greenhouse, lamps)
  const model = merged(solid)
  model.add(...merged(panes).children)
  return model
}

// The greenhouse once built, redrawn only when its plot or its trays change.
export class GreenhouseOnFarm {
  readonly group = Object.assign(new THREE.Group(), { name: 'greenhouse' })
  targets: THREE.Object3D[] = []
  private key = ''
  private readonly lamps: Lamps

  constructor(glow: Glow) {
    this.lamps = greenhouseLamps(glow)
  }

  set(farm: FarmOut) {
    const { greenhouse: building } = farm.layout
    const key = JSON.stringify([building, building && farm.greenhouse.trays])
    if (key === this.key) return
    this.key = key
    this.clear()
    if (!building) return
    const model = greenhouseModel(building, farm.greenhouse, this.lamps)
    this.group.add(model)
    this.targets = [model]
  }

  private clear() {
    for (const child of [...this.group.children]) {
      child.removeFromParent()
      disposeOwned(child)
    }
    this.targets = []
  }

  dispose() {
    this.clear()
    this.lamps.pool.emissiveMap?.dispose()
    this.group.removeFromParent()
  }
}
