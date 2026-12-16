import * as THREE from 'three'
import type { FarmOut } from '../api/types'
import { tinted } from '../farm/farmModels'
import type { Point } from '../farm/grid'
import { miniature } from './miniature'
import type { InteriorPlan, Opens, Station } from './plan'
import type { Fixtures, Glows } from './registry'
import { authoredFittings, roomParts, workshopParts } from './roomModels'
import { block, faceOf, type Finishes, onFace, sizeOn } from './shell'

// The shed inside: one board-lined potting workshop on a brick floor. The workbench stands under the north window
// between two sets of open shelves, where whatever is stored in the shed is kept; the garden tools hang on the west wall.
export const SHED: InteriorPlan = {
  key: 'shed',
  name: 'Shed',
  wall: 3,
  rooms: [{ key: 'workshop', name: 'Workshop', x: 0, y: 0, w: 8, h: 5, floor: 'bricks', lining: 'boards', plaster: 0xc7a47a, panel: 0x8a6446 }],
  openings: [
    { kind: 'door', room: 'workshop', side: 'south', at: 4, width: 1 },
    { kind: 'window', room: 'workshop', side: 'north', at: 3.2, width: 1.6 },
    { kind: 'window', room: 'workshop', side: 'east', at: 1.4, width: 1.6 },
    { kind: 'window', room: 'workshop', side: 'south', at: 1.2, width: 1.6 },
  ],
  reserved: [],
}

const WOOD = 0x9a7048
const TOP = 0xb4875a
const DARK = 0x6e4c30
const CLAY = 0xc0704a
const CLAY_DARK = 0xa65e3c
const SOIL = 0x4a3426
const TIN = 0x9aa3a6
const SACKING = 0xb79d70
const IRON = 0x3c3834
const HERBS = [0x8a9a6a, 0x9aa978, 0x7d8a5c, 0xa3a17a]
const SHELF_XS = [1, 7]
// The shelf boards' heights, as `assets/interiors/shed.py` builds them; decorations stand on the middle three.
const BOARDS = [0.1, 0.72, 1.34, 1.96, 2.48]
const SLOT = 0.48
const SPOTS = 3
export const SHELF_SLOTS = SHELF_XS.length * 3 * SPOTS

const tiles = (xs: number[], y: number): Point[] => xs.map((x) => ({ x, y }))

// A painted cylinder, `top` and `bottom` its radii, centred at x, y, z.
export function round(
  group: THREE.Group,
  material: THREE.Material,
  color: number,
  [top, bottom, tall]: [number, number, number],
  [x, y, z]: [number, number, number],
  sides = 16,
) {
  const geometry = tinted(`shed-round-${top}-${bottom}-${tall}-${sides}`, color, () => new THREE.CylinderGeometry(top, bottom, tall, sides))
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

// A terracotta pot with its rim, standing at x, y, z, or a stack of them.
export function pots(group: THREE.Group, f: Finishes, [x, y, z]: [number, number, number], size = 1, stack = 1) {
  for (let k = 0; k < stack; k++) {
    const foot = y + k * 0.06 * size
    round(group, f.matte, CLAY, [0.1 * size, 0.075 * size, 0.15 * size], [x, foot + 0.075 * size, z])
    round(group, f.matte, CLAY_DARK, [0.112 * size, 0.108 * size, 0.035 * size], [x, foot + 0.14 * size, z])
  }
}

export function wateringCan(group: THREE.Group, f: Finishes, x: number, y: number, z: number) {
  round(group, f.glossy, TIN, [0.11, 0.12, 0.22], [x, y + 0.11, z], 18)
  round(group, f.glossy, TIN, [0.015, 0.025, 0.34], [x + 0.2, y + 0.2, z], 8).rotation.z = -0.9
  round(group, f.glossy, TIN, [0.035, 0.02, 0.04], [x + 0.33, y + 0.31, z], 10).rotation.z = -0.9
  block(group, f.glossy, TIN, [0.2, 0.025, 0.03], [x - 0.02, y + 0.3, z], 0.01)
  for (const dx of [-0.11, 0.07]) block(group, f.glossy, TIN, [0.025, 0.09, 0.03], [x + dx, y + 0.255, z], 0.01)
}

// The workbench under the north window: soil heaped on its top with a trowel in it, a seed tray of seedlings, pots
// stacked and a watering can, sacks and a bucket on the shelf below, and herbs hung to dry over the window.
function workbench(group: THREE.Group, f: Finishes) {
  const [x0, x1] = [2.08, 5.92]
  const mid = (x0 + x1) / 2
  block(group, f.matte, TOP, [x1 - x0, 0.08, 0.74], [mid, 0.9, 0.39], 0.02)
  block(group, f.matte, WOOD, [x1 - x0, 0.2, 0.04], [mid, 1.0, 0.03], 0.01)
  block(group, f.matte, WOOD, [x1 - x0 - 0.1, 0.1, 0.03], [mid, 0.81, 0.74], 0.01)
  for (const x of [x0 + 0.08, x1 - 0.08]) for (const z of [0.1, 0.68]) block(group, f.matte, DARK, [0.08, 0.86, 0.08], [x, 0.43, z], 0.015)
  block(group, f.matte, WOOD, [x1 - x0 - 0.12, 0.04, 0.62], [mid, 0.22, 0.39], 0.01)
  const heap = new THREE.Mesh(tinted('shed-heap', SOIL, () => new THREE.SphereGeometry(0.42, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 0.6)), f.matte)
  heap.position.set(2.95, 0.94, 0.38)
  heap.castShadow = true
  heap.receiveShadow = true
  group.add(heap)
  block(group, f.glossy, 0x8f979a, [0.08, 0.02, 0.14], [3.2, 1.14, 0.42], 0.008).rotation.set(0.6, 0, 0.3)
  block(group, f.matte, DARK, [0.035, 0.035, 0.14], [3.25, 1.2, 0.5], 0.015).rotation.set(0.6, 0, 0.3)
  block(group, f.matte, 0x3d3a33, [0.72, 0.06, 0.42], [4.55, 0.97, 0.4], 0.01)
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 5; c++) {
      const [x, z] = [4.27 + c * 0.14, 0.28 + r * 0.12]
      block(group, f.matte, 0x5a4232, [0.1, 0.02, 0.09], [x, 1.005, z], 0.008)
      block(group, f.matte, (r + c) % 2 ? 0x7da35a : 0x6b9450, [0.07, 0.06, 0.035], [x, 1.05, z], 0.015).rotation.y = (r * 5 + c) * 0.7
    }
  pots(group, f, [3.65, 0.94, 0.3], 1, 4)
  pots(group, f, [3.85, 0.94, 0.56])
  wateringCan(group, f, 5.3, 0.94, 0.4)
  round(group, f.matte, 0xd8c08e, [0.055, 0.055, 0.09], [5.72, 0.985, 0.2])
  for (const [x, k] of [[2.55, 0], [3.2, 1]] as const) {
    block(group, f.matte, SACKING, [0.55, 0.42, 0.38], [x, 0.45, 0.36], 0.12).rotation.z = k ? 0.06 : -0.04
    block(group, f.matte, 0x8a6a45, [0.56, 0.06, 0.39], [x, 0.5, 0.36], 0.03).rotation.z = k ? 0.06 : -0.04
  }
  pots(group, f, [4.3, 0.24, 0.36], 1.7, 3)
  round(group, f.glossy, TIN, [0.17, 0.13, 0.3], [5.2, 0.39, 0.38], 20)
  block(group, f.matte, 0x8c6b3c, [x1 - x0 - 1.6, 0.04, 0.04], [mid, 2.62, 0.16], 0.015)
  HERBS.forEach((color, k) => {
    const x = 3.35 + k * 0.44
    round(group, f.matte, 0xd8c08e, [0.012, 0.012, 0.1], [x, 2.56, 0.16], 6)
    round(group, f.matte, 0x8a7350, [0.025, 0.035, 0.16], [x, 2.44, 0.16], 8)
    round(group, f.matte, 0xd8c08e, [0.04, 0.04, 0.03], [x, 2.47, 0.16], 8)
    for (const [dx, dy, dz] of [[-0.05, 0, 0], [0.05, 0.01, 0.02], [0, -0.07, -0.01], [0.01, 0.02, 0.05]] as const)
      block(group, f.matte, color, [0.1, 0.13, 0.09], [x + dx, 2.28 + dy, 0.16 + dz], 0.045).rotation.set(dz * 6, k + dx * 9, dx * 4)
  })
}

// Open shelves on the north wall: the lowest board holds sacks and pots, the top one baskets, and the three between
// hold what is stored, three to a board.
function shelves(group: THREE.Group, f: Finishes, x: number) {
  for (const dx of [-0.88, 0.88]) for (const z of [0.04, 0.42]) block(group, f.matte, DARK, [0.06, 2.52, 0.06], [x + dx, 1.26, z], 0.015)
  for (const y of BOARDS) block(group, f.matte, WOOD, [1.82, 0.04, 0.46], [x, y, 0.23], 0.01)
  block(group, f.matte, SACKING, [0.5, 0.32, 0.34], [x - 0.5, 0.28, 0.24], 0.1)
  pots(group, f, [x + 0.15, 0.12, 0.24], 1.3, 3)
  pots(group, f, [x + 0.6, 0.12, 0.26], 1.3)
  for (const [dx, wide] of [[-0.48, 0.5], [0.3, 0.62]] as const) {
    block(group, f.matte, 0xb08a55, [wide, 0.24, 0.36], [x + dx, 2.62, 0.24], 0.05)
    block(group, f.matte, 0x96713f, [wide + 0.02, 0.04, 0.37], [x + dx, 2.72, 0.24], 0.02)
  }
}

// Where the `k`th stored piece stands: the shelf units in turn, three to a board, from the lowest of the middle three.
export const slotAt = (k: number): [number, number, number] => {
  const unit = k % SHELF_XS.length
  const spot = Math.floor(k / SHELF_XS.length) % SPOTS
  const board = 1 + Math.floor(k / (SHELF_XS.length * SPOTS))
  return [SHELF_XS[unit] + (spot - 1) * 0.58, BOARDS[board] + 0.02, 0.24]
}

// Long-handled tools hung from a rail on the west wall, heads down, then shears, a trowel and a coiled hose.
function toolWall(group: THREE.Group, f: Finishes) {
  const face = faceOf(SHED.rooms[0], 'west')
  const at = (u: number, v: number, w: number) => onFace(face, u, v, w)
  block(group, f.matte, 0xd9bf94, sizeOn(face, 3.3, 1.75, 0.03), at(2.55, 1.2, 0.015), 0.01)
  for (const v of [0.33, 2.08]) block(group, f.matte, DARK, sizeOn(face, 3.36, 0.06, 0.04), at(2.55, v, 0.03), 0.01)
  block(group, f.matte, DARK, sizeOn(face, 3.1, 0.09, 0.05), at(2.45, 1.92, 0.05), 0.015)
  for (let k = 0; k < 4; k++) {
    const u = 1.25 + k * 0.48
    block(group, f.matte, DARK, sizeOn(face, 0.05, 0.05, 0.12), at(u, 1.86, 0.1), 0.01)
    block(group, f.matte, 0xa98257, sizeOn(face, 0.06, 1.2, 0.06), at(u, 1.25, 0.13), 0.02)
  }
  block(group, f.glossy, 0x8f979a, sizeOn(face, 0.24, 0.32, 0.03), at(1.25, 0.5, 0.13), 0.04)
  for (let k = 0; k < 4; k++) block(group, f.glossy, IRON, sizeOn(face, 0.025, 0.26, 0.025), at(1.6 + k * 0.06, 0.5, 0.11), 0.008)
  block(group, f.glossy, IRON, sizeOn(face, 0.24, 0.035, 0.03), at(1.69, 0.64, 0.11), 0.01)
  block(group, f.glossy, IRON, sizeOn(face, 0.44, 0.04, 0.04), at(2.21, 0.63, 0.11), 0.01)
  for (let k = 0; k < 7; k++) block(group, f.glossy, IRON, sizeOn(face, 0.02, 0.08, 0.02), at(2.03 + k * 0.06, 0.57, 0.11), 0.006)
  block(group, f.glossy, IRON, sizeOn(face, 0.18, 0.12, 0.025), at(2.69, 0.6, 0.12), 0.01)
  for (const du of [-0.04, 0.04]) block(group, f.glossy, 0x8f979a, sizeOn(face, 0.03, 0.22, 0.015), at(3.25 + du, 1.55, 0.09), 0.008).rotation.x = du * 4
  block(group, f.matte, 0xa65d43, sizeOn(face, 0.12, 0.12, 0.04), at(3.25, 1.38, 0.09), 0.03)
  block(group, f.glossy, 0x8f979a, sizeOn(face, 0.07, 0.14, 0.02), at(3.5, 1.5, 0.09), 0.02)
  block(group, f.matte, 0xa98257, sizeOn(face, 0.035, 0.12, 0.035), at(3.5, 1.64, 0.09), 0.015)
  const hose = new THREE.Mesh(tinted('shed-hose', 0x5f7d4a, () => new THREE.TorusGeometry(0.2, 0.035, 8, 28)), f.matte)
  hose.position.set(...at(3.95, 1.45, 0.08))
  hose.rotation.y = Math.PI / 2
  hose.castShadow = true
  group.add(hose)
}

// Sacks of compost and a stack of big pots by the east wall, a crate of bulbs in the south-west corner, a coir mat
// inside the door.
function floorThings(group: THREE.Group, f: Finishes) {
  block(group, f.matte, SACKING, [0.55, 0.62, 0.4], [7.55, 0.33, 3.35], 0.14).rotation.z = 0.08
  block(group, f.matte, 0xa98f63, [0.52, 0.5, 0.38], [7.45, 0.27, 3.75], 0.13).rotation.set(0, 0.3, -0.06)
  block(group, f.matte, 0x6f8a56, [0.4, 0.12, 0.02], [7.55, 0.38, 3.56], 0.02)
  pots(group, f, [7.45, 0.05, 4.5], 2.2, 3)
  round(group, f.glossy, TIN, [0.18, 0.14, 0.3], [6.95, 0.2, 4.6], 20)
  block(group, f.matte, WOOD, [0.75, 0.38, 0.55], [0.5, 0.24, 4.5], 0.02)
  for (let k = 0; k < 9; k++) {
    const [x, z] = [0.24 + (k % 3) * 0.24 + (k > 5 ? 0.06 : 0), 4.36 + Math.floor(k / 3) * 0.13]
    block(group, f.matte, k % 3 ? 0xc9a26b : 0xa9744a, [0.13, 0.11, 0.13], [x, 0.45, z], 0.05)
  }
  block(group, f.matte, 0x9c7a4c, [0.9, 0.025, 0.55], [4.5, 0.062, 4.55], 0.01)
}

// A caged bulkhead lamp on the north wall.
function lamp(group: THREE.Group, f: Finishes, glows: Glows, x: number, y: number) {
  block(group, f.glossy, IRON, [0.2, 0.2, 0.04], [x, y, 0.02], 0.03)
  block(group, glows.shade, 0xffffff, [0.15, 0.15, 0.1], [x, y, 0.08], 0.06)
  for (const dx of [-0.045, 0.045]) block(group, f.glossy, IRON, [0.015, 0.17, 0.015], [x + dx, y, 0.135], 0.006)
  block(group, f.glossy, IRON, [0.17, 0.015, 0.015], [x, y, 0.135], 0.006)
}

function built(group: THREE.Group, f: Finishes, glows: Glows) {
  workbench(group, f)
  for (const x of SHELF_XS) shelves(group, f, x)
  toolWall(group, f)
  floorThings(group, f)
  for (const x of [2.65, 5.35]) lamp(group, f, glows, x, 2.05)
}

// The pressing bench under the east window, its back to the wall and its length along the two tiles before it, and
// the floor beside it where he stands to use the flower press on it.
export const PRESS: Station = { at: { x: 6, y: 2 }, by: [{ x: 7, y: 1 }, { x: 7, y: 2 }], opens: { kind: 'press' }, stand: { x: 6.9, z: 2.2 } }

// The east wall's pieces in the frame they are authored in: x along the wall, turned to face into the room.
function onEastWall(group: THREE.Group, x: number, z: number) {
  group.position.set(x, 0, z)
  group.rotation.y = -Math.PI / 2
  return group
}

function pressBench(f: Finishes, glows: Glows) {
  const group = new THREE.Group()
  const parts = workshopParts('press')
  if (parts) group.add(...authoredFittings(parts, [''], f, glows))
  return onEastWall(group, SHED.rooms[0].w - 0.3, 2)
}

// The drying rack is a peg rail on the east wall over the sacks, its pegs' tips along x as `assets/workshop/rack.py`
// spaces them; bunches hang from them, drying or tied, as many as there are pegs.
const RACK_Z = 4
const PEG_TIPS = Array.from({ length: 6 }, (_, k) => [-0.6 + k * 0.24, 2.06, 0.12] as const)
export const HUNG = 'hung-bunch'

function dryingRack(f: Finishes, glows: Glows) {
  const group = new THREE.Group()
  const parts = workshopParts('rack')
  if (parts) group.add(...authoredFittings(parts, [''], f, glows))
  return onEastWall(group, SHED.rooms[0].w, RACK_Z)
}

function hungBunches(count: number, f: Finishes) {
  const group = new THREE.Group()
  const parts = workshopParts('rack')
  PEG_TIPS.slice(0, count).forEach(([x, y, z], k) => {
    const geometry = parts?.get(`Bunch${k % 3}_Body`)
    if (!geometry) return
    const mesh = new THREE.Mesh(geometry, f.matte)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    group.add(mesh)
  })
  return onEastWall(group, SHED.rooms[0].w, RACK_Z)
}

// The workbench, shelves, tool wall, sacks, crates and lamps. They are authored, and built here in code only while the
// authored file cannot be had.
export function furnishShed(_level: number, f: Finishes, glows: Glows): Fixtures {
  const group = new THREE.Group()
  const parts = roomParts('shed')
  if (parts) group.add(...authoredFittings(parts, [''], f, glows))
  else built(group, f, glows)
  group.add(pressBench(f, glows), dryingRack(f, glows))
  const opens: Opens = { kind: 'shed' }
  return {
    group,
    flames: null,
    lamps: [new THREE.Vector3(2.65, 2.05, 0.7), new THREE.Vector3(5.35, 2.05, 0.7)],
    fire: null,
    blocked: [...tiles([0, 1, 2, 3, 4, 5, 6, 7], 0), ...PRESS.by, { x: 7, y: 3 }, { x: 7, y: 4 }, { x: 0, y: 4 }],
    stations: [
      { at: { x: 4, y: 1 }, by: tiles([2, 3, 4, 5], 0), opens },
      { at: { x: 1, y: 1 }, by: tiles([0, 1], 0), opens },
      { at: { x: 6, y: 1 }, by: tiles([6, 7], 0), opens },
      PRESS,
    ],
  }
}

// The decorations kept in the shed, as many as its shelves hold, then a key for each bunch hung on the rack.
export const storedIn = (farm: FarmOut) => [
  ...farm.decorations.filter(({ x }) => x === null).map(({ item_key }) => item_key).slice(0, SHELF_SLOTS),
  ...Array<string>(Math.min(farm.hung_bunches, PEG_TIPS.length)).fill(HUNG),
]

export function displayShed(keys: string[], f: Finishes): { group: THREE.Group; stations: Station[] } {
  const stored = keys.filter((key) => key !== HUNG)
  const group = new THREE.Group().add(hungBunches(keys.length - stored.length, f))
  stored.forEach((key, k) => {
    const mesh = new THREE.Mesh(miniature(key, SLOT), f.matte)
    mesh.position.set(...slotAt(k))
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  })
  return { group, stations: [] }
}
