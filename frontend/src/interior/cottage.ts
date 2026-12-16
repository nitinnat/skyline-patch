import * as THREE from 'three'
import { tinted } from '../farm/farmModels'
import type { Hung } from './furniture'
import { type InteriorPlan, type Opening, roomOf, type Station } from './plan'
import type { Fixtures, Glows } from './registry'
import { authoredFittings, larderParts, roomParts, unsoldParts } from './roomModels'
import { block, faceOf, type Finishes, onFace, sizeOn } from './shell'

// The cottage inside: a living room round the hearth and a kitchen through an arch to the east, its front door in the
// living room's south wall. The north-west corner of the living room is kept for the stairs up to the loft.
export const COTTAGE: InteriorPlan = {
  key: 'cottage',
  name: 'Cottage',
  wall: 3,
  rooms: [
    { key: 'living', name: 'Living room', x: 0, y: 0, w: 8, h: 6, floor: 'boards', plaster: 0xf2e6d0, panel: 0x9c7350 },
    { key: 'kitchen', name: 'Kitchen', x: 8, y: 0, w: 6, h: 6, floor: 'tiles', plaster: 0xf1ecdc, panel: 0x8fa38a },
  ],
  openings: [
    { kind: 'door', room: 'living', side: 'south', at: 3, width: 1 },
    { kind: 'arch', room: 'living', side: 'east', at: 2, width: 2 },
    { kind: 'window', room: 'living', side: 'north', at: 5.3, width: 1.6 },
    { kind: 'window', room: 'living', side: 'west', at: 2.2, width: 1.6 },
    { kind: 'window', room: 'living', side: 'south', at: 0.8, width: 1.6 },
    { kind: 'window', room: 'living', side: 'south', at: 5.4, width: 1.6 },
    { kind: 'window', room: 'kitchen', side: 'north', at: 2, width: 1.6 },
    { kind: 'window', room: 'kitchen', side: 'east', at: 2.2, width: 1.6 },
    { kind: 'window', room: 'kitchen', side: 'south', at: 2.2, width: 1.6 },
  ],
  reserved: [{ for: 'stairs', x: 0, y: 0, w: 2, h: 1 }],
}

// The walls the hearth and its chimney breast, the stairs-corner shelf and the kitchen's counters, shelves and range
// cover, so pictures hang elsewhere.
export const COTTAGE_HUNG: Hung[] = [
  { room: 'living', side: 'north', from: 0.9, to: 5 },
  { room: 'kitchen', side: 'north', from: 8, to: 14 },
  { room: 'kitchen', side: 'west', from: 0, to: 1 },
  { room: 'kitchen', side: 'east', from: 0, to: 1 },
]

const DARK = 0x5c4130
const OAK = 0xa87b52
const IRON = 0x34302e
const CREAM = 0xf3ece0
const STONES = [0xb3a898, 0x9f9587, 0xc2b8a8, 0x8f877b, 0xaba08f]
const BOOKS = [0x8c5a46, 0x5f7468, 0xc2a36b, 0x6d6f8a, 0xa8806b, 0x4f5f58, 0xd8c7a0]
const CURTAIN = { living: 0xd9c4a3, kitchen: 0xcbd5c0 }

const hash = (k: number) => Math.abs(Math.sin(k * 127.1) * 43758.5) % 1

// A clump of flame standing on `foot`, which the room scales about it as it flickers.
function clump(flame: THREE.Mesh, foot: THREE.Vector3) {
  const pivot = new THREE.Group()
  pivot.position.copy(foot)
  pivot.add(flame)
  return pivot
}

// Three tongues of flame over the logs.
function flames(glows: Glows, x: number) {
  const group = new THREE.Group()
  const cone = tinted('flame', 0xffa040, () => new THREE.ConeGeometry(0.075, 1, 8).translate(0, 0.5, 0))
  for (const [dx, h] of [[-0.1, 0.3], [0.08, 0.38], [0.2, 0.46]] as const) {
    const flame = new THREE.Mesh(cone, glows.flame)
    flame.scale.y = h
    group.add(clump(flame, new THREE.Vector3(x + dx, 0.24, 0.44)))
  }
  return group
}

// The hearth's authored flames, each clump standing on the middle of its lowest point.
function authoredFlames(parts: Map<string, THREE.BufferGeometry>, glows: Glows) {
  const group = new THREE.Group()
  for (const [name, geometry] of parts) {
    if (!name.startsWith('Hearth_Flame')) continue
    geometry.computeBoundingBox()
    const box = geometry.boundingBox ?? new THREE.Box3()
    const foot = box.getCenter(new THREE.Vector3()).setY(box.min.y)
    const flame = new THREE.Mesh(geometry, glows.flame)
    flame.position.copy(foot).negate()
    group.add(clump(flame, foot))
  }
  return group
}

// A stone fireplace with a timber mantel and a plaster chimney breast to the ceiling, logs in the firebox.
function hearth(group: THREE.Group, f: Finishes, glows: Glows, x: number) {
  const plaster = roomOf(COTTAGE, 'living').plaster
  block(group, f.matte, 0x8a8174, [2.2, 1.25, 0.5], [x, 0.625, 0.25], 0.03)
  for (let row = 0; row < 5; row++)
    for (let k = 0; k < 6; k++) {
      const u = x - 1.0 + k * 0.4 + (row % 2 ? 0.2 : 0)
      const v = 0.14 + row * 0.24
      if (Math.abs(u - x) < 0.6 && v < 0.95) continue
      if (u > x + 1.08) continue
      const wide = 0.34 + hash(row * 6 + k) * 0.06
      block(group, f.matte, STONES[(row * 3 + k) % STONES.length], [wide, 0.21, 0.06], [u, v, 0.52], 0.04)
    }
  block(group, f.matte, 0x231b17, [1.1, 0.85, 0.32], [x, 0.53, 0.36], 0.02)
  block(group, f.matte, 0x8f877b, [2.5, 0.08, 0.6], [x, 0.04, 0.78], 0.02)
  block(group, f.matte, DARK, [2.5, 0.16, 0.36], [x, 1.33, 0.32], 0.025)
  block(group, f.matte, plaster, [1.7, 1.6, 0.42], [x, 2.2, 0.21], 0.02)
  for (const dx of [-0.18, 0, 0.18]) block(group, f.matte, dx ? 0x6b4a2f : 0x7d5a3a, [0.12, 0.12, 0.62], [x + dx, 0.2 + (dx ? 0 : 0.1), 0.42], 0.05).rotation.y = Math.PI / 2
  block(group, glows.ember, 0xffffff, [0.55, 0.05, 0.22], [x, 0.16, 0.44], 0.02)
  candle(group, f, glows, x - 0.95, 1.41)
  candle(group, f, glows, x + 0.95, 1.41)
  block(group, f.matte, DARK, [0.5, 0.42, 0.04], [x + 0.35, 1.62, 0.2], 0.01).rotation.x = -0.12
  block(group, f.matte, 0x9fb3a3, [0.4, 0.32, 0.02], [x + 0.35, 1.62, 0.225], 0.005).rotation.x = -0.12
  block(group, f.glossy, 0x7f9a8c, [0.16, 0.22, 0.16], [x - 0.4, 1.52, 0.3], 0.05)
}

function candle(group: THREE.Group, f: Finishes, glows: Glows, x: number, y: number) {
  block(group, f.glossy, 0xb08d57, [0.12, 0.03, 0.12], [x, y, 0.3], 0.01)
  block(group, f.matte, CREAM, [0.05, 0.2, 0.05], [x, y + 0.11, 0.3], 0.02)
  block(group, glows.shade, 0xffffff, [0.022, 0.04, 0.022], [x, y + 0.24, 0.3], 0.008)
}

// Before the chimney is built, a small iron stove on a tiled pad, its flue up through the ceiling.
function stove(group: THREE.Group, f: Finishes, glows: Glows, x: number) {
  block(group, f.glossy, 0xa8705a, [1.2, 1.4, 0.04], [x, 0.8, 0.02], 0.005)
  block(group, f.matte, 0x8f877b, [1.4, 0.06, 1.0], [x, 0.03, 0.55], 0.02)
  block(group, f.glossy, IRON, [0.7, 0.7, 0.6], [x, 0.5, 0.5], 0.06)
  block(group, f.glossy, IRON, [0.78, 0.06, 0.66], [x, 0.87, 0.5], 0.02)
  for (const dx of [-0.28, 0.28]) for (const dz of [0.28, 0.72]) block(group, f.glossy, IRON, [0.06, 0.16, 0.06], [x + dx, 0.08, dz], 0.02)
  block(group, glows.ember, 0xffffff, [0.36, 0.22, 0.02], [x, 0.5, 0.81], 0.01)
  const flue = new THREE.Mesh(tinted('flue', IRON, () => new THREE.CylinderGeometry(0.09, 0.09, 2.1, 14)), f.glossy)
  flue.position.set(x, 1.95, 0.5)
  flue.castShadow = true
  group.add(flue)
}

function sconce(group: THREE.Group, f: Finishes, glows: Glows, x: number, y: number) {
  block(group, f.glossy, 0x8c6b3c, [0.12, 0.2, 0.04], [x, y - 0.05, 0.02], 0.015)
  block(group, f.glossy, 0x8c6b3c, [0.03, 0.03, 0.2], [x, y, 0.12], 0.01)
  const shade = new THREE.Mesh(tinted('sconce-shade', 0xffffff, () => new THREE.CylinderGeometry(0.08, 0.14, 0.2, 18, 1, true)), glows.shade)
  shade.position.set(x, y + 0.1, 0.24)
  group.add(shade)
}

// Two pleated drapes on a rod either side of every window the camera looks at.
function curtains(group: THREE.Group, f: Finishes, opening: Opening) {
  const room = roomOf(COTTAGE, opening.room)
  const face = faceOf(room, opening.side)
  const start = (opening.side === 'north' || opening.side === 'south' ? room.x : room.y) + opening.at
  const end = start + opening.width
  const color = CURTAIN[opening.room === 'kitchen' ? 'kitchen' : 'living']
  block(group, f.glossy, 0x8c6b3c, sizeOn(face, opening.width + 0.8, 0.035, 0.035), onFace(face, (start + end) / 2, 2.66, 0.12), 0.015)
  for (const [edge, out] of [[start, -1], [end, 1]] as const)
    for (let k = 0; k < 3; k++) {
      const u = edge + out * (0.02 + k * 0.1)
      block(group, f.matte, k === 1 ? new THREE.Color(color).multiplyScalar(0.92).getHex() : color, sizeOn(face, 0.12, 1.75, 0.05), onFace(face, u, 1.74, 0.1 + (k % 2) * 0.03), 0.025)
    }
}

// Base cabinets under a timber worktop along the north wall, east of the larder, a ceramic sink under the window, an
// enamel range at the east end and tiles behind.
function kitchen(group: THREE.Group, f: Finishes) {
  const [x0, x1] = [9, 13.9]
  block(group, f.matte, 0x8fa38a, [x1 - x0, 0.86, 0.6], [(x0 + x1) / 2, 0.47, 0.32], 0.02)
  block(group, f.matte, 0x5f4a3a, [x1 - x0, 0.08, 0.5], [(x0 + x1) / 2, 0.04, 0.3], 0.01)
  for (let x = x0 + 0.3; x < 12.3; x += 0.6) {
    block(group, f.matte, 0x9bb096, [0.54, 0.7, 0.03], [x, 0.5, 0.63], 0.02)
    block(group, f.glossy, 0xb08d57, [0.04, 0.04, 0.04], [x + 0.18, 0.72, 0.66], 0.02)
  }
  block(group, f.matte, 0xb98d5c, [x1 - x0 + 0.06, 0.07, 0.68], [(x0 + x1) / 2, 0.935, 0.34], 0.02)
  block(group, f.glossy, CREAM, [0.9, 0.22, 0.52], [10.8, 0.86, 0.36], 0.05)
  block(group, f.glossy, 0x8f9aa0, [0.72, 0.04, 0.38], [10.8, 0.96, 0.34], 0.02)
  block(group, f.glossy, 0xb08d57, [0.04, 0.3, 0.04], [10.8, 1.12, 0.1], 0.02)
  block(group, f.glossy, 0xb08d57, [0.04, 0.04, 0.2], [10.8, 1.26, 0.18], 0.02)
  block(group, f.glossy, 0xe6dcc6, [1.0, 0.92, 0.64], [13.3, 0.5, 0.33], 0.04)
  block(group, f.glossy, 0x2e2a28, [0.92, 0.04, 0.56], [13.3, 0.975, 0.33], 0.02)
  block(group, f.glossy, 0x3a3532, [0.7, 0.36, 0.03], [13.3, 0.45, 0.66], 0.03)
  for (const dx of [-0.3, -0.1, 0.1, 0.3]) block(group, f.glossy, 0x2e2a28, [0.06, 0.06, 0.04], [13.3 + dx, 0.82, 0.66], 0.03)
  for (let row = 0; row < 4; row++)
    for (let k = 0; k < 19; k++) {
      const u = x0 + 0.15 + k * 0.3 + (row % 2 ? 0.15 : 0)
      if (u > x1 - 0.1 || (u > 9.9 && u < 11.7 && row > 0)) continue
      block(group, f.glossy, row % 2 ? 0xefe8da : 0xf4eee2, [0.28, 0.13, 0.02], [u, 1.05 + row * 0.15, 0.012], 0.01)
    }
  block(group, f.glossy, 0x8c6b3c, [1.2, 0.03, 0.03], [13.1, 2.15, 0.2], 0.01)
  for (const [dx, r] of [[-0.4, 0.13], [-0.05, 0.16], [0.32, 0.11]] as const) {
    block(group, f.glossy, 0x8c6b3c, [0.015, 0.16, 0.015], [13.1 + dx, 2.06, 0.2], 0.005)
    block(group, f.glossy, 0x9a6a46, [r * 2, r * 2, 0.04], [13.1 + dx, 1.96 - r, 0.22], r)
  }
}

// A cushioned window seat under the living room's north window, drawers below.
function windowSeat(group: THREE.Group, f: Finishes) {
  block(group, f.matte, CREAM, [1.8, 0.48, 0.55], [6.1, 0.24, 0.3], 0.02)
  for (const dx of [-0.42, 0.42]) {
    block(group, f.matte, 0xe9e0cf, [0.78, 0.26, 0.03], [6.1 + dx, 0.24, 0.58], 0.02)
    block(group, f.glossy, 0xb08d57, [0.1, 0.03, 0.03], [6.1 + dx, 0.28, 0.6], 0.012)
  }
  block(group, f.matte, 0x8a9a7b, [1.74, 0.12, 0.5], [6.1, 0.54, 0.31], 0.05)
  block(group, f.matte, 0xc8876a, [0.42, 0.38, 0.14], [5.5, 0.75, 0.16], 0.07).rotation.z = 0.12
  block(group, f.matte, 0xe3d4b5, [0.38, 0.34, 0.13], [6.75, 0.73, 0.16], 0.07).rotation.z = -0.1
}

// A shelf of books over the corner kept for the stairs, room left on it for the seed tin, and the loft ladder there
// once the loft is built.
function corner(group: THREE.Group, f: Finishes, loft: boolean) {
  block(group, f.matte, OAK, [1.2, 0.05, 0.26], [1.55, 2.05, 0.13], 0.01)
  for (let k = 0, x = 1.02; x < 1.4; k++) {
    const thick = 0.06 + hash(k + 3) * 0.05
    const tall = 0.24 + hash(k + 9) * 0.1
    block(group, f.matte, BOOKS[k % BOOKS.length], [thick, tall, 0.19], [x + thick / 2, 2.08 + tall / 2, 0.12], 0.008)
    x += thick + 0.008
  }
  if (!loft) return
  for (const dx of [-0.3, 0.3]) block(group, f.matte, OAK, [0.08, 3.25, 0.08], [0.5 + dx, 1.55, 0.55], 0.02).rotation.x = -0.32
  for (let k = 0; k < 9; k++) {
    const y = 0.3 + k * 0.32
    block(group, f.matte, 0x8d6643, [0.58, 0.05, 0.07], [0.5, y, 0.55 - Math.tan(0.32) * (y - 1.55)], 0.015)
  }
}

// A rug before the hearth and a coir mat inside the front door.
function rugs(group: THREE.Group, f: Finishes) {
  block(group, f.matte, 0xa65d43, [2.8, 0.02, 1.7], [3.5, 0.06, 2.35], 0.01)
  block(group, f.matte, 0xdccdb0, [2.5, 0.022, 1.4], [3.5, 0.062, 2.35], 0.01)
  for (const dz of [-0.45, 0.45]) block(group, f.matte, 0x7a8b9a, [2.3, 0.024, 0.06], [3.5, 0.063, 2.35 + dz], 0.005)
  block(group, f.matte, 0x9c7a4c, [0.9, 0.025, 0.55], [3.5, 0.062, 5.55], 0.01)
}

function built(group: THREE.Group, level: number, f: Finishes, glows: Glows) {
  if (level >= 3) hearth(group, f, glows, 3.5)
  else stove(group, f, glows, 3.5)
  kitchen(group, f)
  windowSeat(group, f)
  corner(group, f, level >= 4)
  rugs(group, f)
  for (const x of [2.15, 4.85]) sconce(group, f, glows, x, 1.95)
  for (const x of [9.62, 12.2]) sconce(group, f, glows, x, 2.05)
}

// The larder cupboard in the kitchen's north-west corner, where the counter run starts, and the floor before it where he
// stands to open it.
export const LARDER: Station = { at: { x: 8, y: 1 }, by: [{ x: 8, y: 0 }], opens: { kind: 'larder' } }

// The almanac open on its reading slope on the window seat, west of the folded throw, and the floor before the seat
// where he stands to read it.
export const ALMANAC: Station = { at: { x: 5, y: 1 }, by: [{ x: 5, y: 0 }], opens: { kind: 'almanac' } }

// The field sketchbook open on the folded throw east of the almanac, and the floor before it where he stands to leaf
// through it.
export const SKETCHBOOK: Station = { at: { x: 6, y: 1 }, by: [{ x: 6, y: 0 }], opens: { kind: 'sketchbook' } }

// The seed tin open on the bookshelf over the stairs corner, and the floor before the corner where he stands to look in
// it.
export const SEED_TIN: Station = { at: { x: 1, y: 1 }, by: [{ x: 1, y: 0 }], opens: { kind: 'seedTin' } }

function station(parts: Map<string, THREE.BufferGeometry> | undefined, x: number, z: number, f: Finishes, glows: Glows) {
  const group = new THREE.Group()
  if (parts) group.add(...authoredFittings(parts, [''], f, glows))
  group.position.set(x, 0, z)
  return group
}

// Everything built into the cottage at its home level: the hearth once the chimney is up (a stove before), the kitchen
// and its larder, the window seat and the almanac and sketchbook on it, the seed tin on the bookshelf, sconces, curtains
// and rugs, and the ladder up to the loft once there is one. They are authored, and all but the larder, almanac,
// sketchbook and seed tin built here in code only while the authored file cannot be had.
export function furnishCottage(level: number, f: Finishes, glows: Glows, dressed: Opening[]): Fixtures {
  const group = new THREE.Group()
  const parts = roomParts('cottage')
  if (parts) group.add(...authoredFittings(parts, ['', level >= 3 ? 'Hearth' : 'Stove', ...(level >= 4 ? ['Ladder'] : [])], f, glows))
  else built(group, level, f, glows)
  group.add(station(larderParts(), LARDER.by[0].x + 0.5, LARDER.by[0].y + 0.5, f, glows))
  group.add(station(unsoldParts('almanac'), 5.9, 0.5, f, glows))
  group.add(station(unsoldParts('sketchbook'), 6.3, 0.5, f, glows))
  group.add(station(unsoldParts('seed_tin'), 1.65, 0.5, f, glows))
  for (const opening of COTTAGE.openings)
    if (opening.kind === 'window' && opening.side !== 'south' && !dressed.includes(opening)) curtains(group, f, opening)
  return {
    group,
    flames: level < 3 ? null : parts ? authoredFlames(parts, glows) : flames(glows, 3.5),
    lamps: [new THREE.Vector3(3.5, 2.1, 0.9), new THREE.Vector3(10.9, 2.2, 1.0)],
    fire: new THREE.Vector3(3.5, 0.5, level >= 3 ? 0.9 : 1.0),
    blocked: [
      ...[8, 9, 10, 11, 12, 13].map((x) => ({ x, y: 0 })),
      ...[2, 3, 4, 5, 6].map((x) => ({ x, y: 0 })),
      ...(level >= 4 ? [{ x: 0, y: 0 }, { x: 1, y: 0 }] : []),
    ],
    stations: [LARDER, ALMANAC, SKETCHBOOK, SEED_TIN],
  }
}
