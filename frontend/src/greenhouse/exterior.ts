import * as THREE from 'three'
import type { Building, FarmOut, Greenhouse } from '../api/types'
import { ball, disposeOwned, type Glow, merged, part } from '../farm/farmModels'
import { box, seedTray } from './trays'

const FRAME = 0xf2f1ea
const BRICK = 0xa86a4f
const STONE = 0x9c958a
const GRAVEL = 0xb9ab95
const WOOD = 0xa07a52
const KNEE = 0.45
const EAVE = 1.9
const RIDGE = 2.7
const BEAM = 0.06
const BENCH_TOP = 0.72
// Trays are drawn a little smaller outside, where four must fit along the back bench.
const TRAY_SCALE = 0.9

// Where each bench slot holds its tray, from the middle of the floor: four along the back, two down each side.
const SLOTS = (w: number, d: number) => [
  ...[-1.5, -0.5, 0.5, 1.5].map((k) => ({ x: k * 0.85, z: -d / 2 + 0.3, turn: 0 })),
  ...[-1, 1].flatMap((side) => [-0.3, 0.5].map((z) => ({ x: side * (w / 2 - 0.3), z, turn: Math.PI / 2 }))),
]

// A glass pane from `a` to `b` along the ground plan, `low` to `high` up; a gable end is a triangle up to `peak`.
function pane(group: THREE.Group, glass: THREE.Material, [ax, az]: [number, number], [bx, bz]: [number, number], low: number, high: number, peak?: number) {
  const length = Math.hypot(bx - ax, bz - az)
  const shape = new THREE.Shape()
  shape.moveTo(-length / 2, low)
  shape.lineTo(length / 2, low)
  shape.lineTo(length / 2, high)
  if (peak !== undefined) shape.lineTo(0, peak)
  shape.lineTo(-length / 2, high)
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), glass)
  mesh.position.set((ax + bx) / 2, 0, (az + bz) / 2)
  mesh.rotation.y = -Math.atan2(bz - az, bx - ax)
  mesh.castShadow = false
  group.add(mesh)
}

// A glass greenhouse on its plot: a stone plinth, a brick knee wall and a white timber frame glazed all round and over
// a ridged roof, so the benches and the seed trays on them show through at their real stages. Pendant lamps light it
// from dusk, warming the floor below them.
export function greenhouseModel({ x, y, w, h, door }: Building, greenhouse: Greenhouse, glow: Glow) {
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })
  const glass = new THREE.MeshStandardMaterial({
    color: 0xe4f3ef,
    transparent: true,
    opacity: 0.18,
    roughness: 0.08,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const W = w - 0.4
  const D = h - 0.5
  const doorX = door[0] + 0.5 - (x + w / 2)
  const solid = new THREE.Group()
  box(solid, matte, STONE, [W + 0.16, 0.1, D + 0.16], [0, 0.05, 0])
  box(solid, matte, GRAVEL, [W - 0.1, 0.02, D - 0.1], [0, 0.11, 0], false)
  const knee = (from: number, to: number, z: number) => box(solid, matte, BRICK, [to - from, KNEE - 0.1, 0.12], [(from + to) / 2, 0.1 + (KNEE - 0.1) / 2, z])
  knee(-W / 2, doorX - 0.42, D / 2)
  knee(doorX + 0.42, W / 2, D / 2)
  knee(-W / 2, W / 2, -D / 2)
  for (const side of [-1, 1]) box(solid, matte, BRICK, [0.12, KNEE - 0.1, D], [side * (W / 2), 0.1 + (KNEE - 0.1) / 2, 0])
  const post = (px: number, pz: number, from = KNEE, to = EAVE) => box(solid, matte, FRAME, [BEAM, to - from, BEAM], [px, (from + to) / 2, pz])
  for (const side of [-1, 1]) for (const end of [-1, 1]) post((side * W) / 2, (end * D) / 2)
  for (const k of [-1, 0, 1]) {
    post((k * W) / 4, -D / 2)
    if (Math.abs((k * W) / 4 - doorX) > 0.5) post((k * W) / 4, D / 2)
  }
  for (const end of [-1, 1]) post((end * W) / 2, 0)
  for (const end of [-1, 1]) {
    box(solid, matte, FRAME, [W + BEAM, BEAM, BEAM], [0, EAVE, (end * D) / 2])
    box(solid, matte, FRAME, [BEAM, BEAM, D + BEAM], [(end * W) / 2, EAVE, 0])
  }
  for (const px of [doorX - 0.42, doorX + 0.42]) post(px, D / 2, 0.1, 1.8)
  box(solid, matte, FRAME, [0.9, BEAM, BEAM], [doorX, 1.8, D / 2])
  box(solid, matte, STONE, [0.9, 0.06, 0.3], [doorX, 0.03, D / 2 + 0.2])
  box(solid, matte, FRAME, [W + 0.12, BEAM, BEAM], [0, RIDGE, 0])
  const slope = Math.hypot(D / 2, RIDGE - EAVE)
  for (const k of [-2, -1, 0, 1, 2])
    for (const end of [-1, 1]) {
      const rafter = box(solid, matte, FRAME, [BEAM, BEAM, slope], [(k * W) / 4, (EAVE + RIDGE) / 2, (end * D) / 4])
      rafter.rotation.x = end * Math.atan2(RIDGE - EAVE, D / 2)
    }
  box(solid, matte, WOOD, [W - 0.2, 0.05, 0.5], [0, BENCH_TOP, -D / 2 + 0.3])
  for (const side of [-1, 1]) box(solid, matte, WOOD, [0.5, 0.05, 1.7], [side * (W / 2 - 0.3), BENCH_TOP, 0.1])
  for (const [bx, bz] of [[-W / 2 + 0.15, -D / 2 + 0.1], [W / 2 - 0.15, -D / 2 + 0.1], [-W / 2 + 0.15, 0.9], [W / 2 - 0.15, 0.9]] as const)
    box(solid, matte, WOOD, [0.05, BENCH_TOP, 0.05], [bx, BENCH_TOP / 2, bz])
  const slots = SLOTS(W, D)
  for (const tray of greenhouse.trays) {
    const slot = slots[tray.slot]
    if (!slot) continue
    const look = { slot: tray.slot, cells: greenhouse.cells, columns: greenhouse.columns, sowings: tray.sowings }
    seedTray(solid, matte, look, [slot.x, BENCH_TOP + 0.025, slot.z], slot.turn).scale.setScalar(TRAY_SCALE)
  }
  for (const bx of [-0.8, 0.8]) {
    box(solid, matte, 0x3c3834, [0.01, RIDGE - 2.3, 0.01], [bx, (RIDGE + 2.3) / 2, 0], false)
    part(solid, ball(0.07), glow.bulb, bx, 2.25, 0, false)
  }
  part(solid, new THREE.PlaneGeometry(W - 0.8, D - 0.8).rotateX(-Math.PI / 2), glow.halo, 0, 0.13, 0.15, false)
  const panes = new THREE.Group()
  pane(panes, glass, [-W / 2, D / 2], [W / 2, D / 2], KNEE, EAVE)
  pane(panes, glass, [-W / 2, -D / 2], [W / 2, -D / 2], KNEE, EAVE)
  for (const side of [-1, 1]) pane(panes, glass, [side * (W / 2), -D / 2], [side * (W / 2), D / 2], KNEE, EAVE, RIDGE)
  for (const end of [-1, 1]) {
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(W, slope), glass)
    roof.position.set(0, (EAVE + RIDGE) / 2, (end * D) / 4)
    roof.rotation.x = -Math.PI / 2 + end * Math.atan2(RIDGE - EAVE, D / 2)
    panes.add(roof)
  }
  const model = merged(solid)
  model.add(...merged(panes).children)
  model.traverse((child) => (child.name = 'greenhouse'))
  model.position.set(x + w / 2, 0, y + h / 2)
  model.userData.tile = { x, y }
  return model
}


// The greenhouse once built, redrawn only when its plot or its trays change.
export class GreenhouseOnFarm {
  readonly group = Object.assign(new THREE.Group(), { name: 'greenhouse' })
  targets: THREE.Object3D[] = []
  private key = ''

  constructor(private readonly glow: Glow) {}

  set(farm: FarmOut) {
    const { greenhouse: building } = farm.layout
    const key = JSON.stringify([building, building && farm.greenhouse.trays])
    if (key === this.key) return
    this.key = key
    this.clear()
    if (!building) return
    const model = greenhouseModel(building, farm.greenhouse, this.glow)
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
    this.group.removeFromParent()
  }
}
