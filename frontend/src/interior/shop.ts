import * as THREE from 'three'
import type { FarmOut } from '../api/types'
import { tinted } from '../farm/farmModels'
import type { Point } from '../farm/grid'
import type { Season } from '../world/season'
import { miniature } from './miniature'
import type { InteriorPlan, Opens, Station } from './plan'
import type { Fixtures, Glows } from './registry'
import { authoredFittings, roomParts } from './roomModels'
import { pots, round, wateringCan } from './shed'
import { block, faceOf, type Finishes, onFace, sizeOn } from './shell'

// The shop inside: one room panelled in the sage of its outside walls. The counter stands to the west before shelves of
// the year's stock, a seed table under the north window, and the season's pieces each on a display of its own.
export const SHOP: InteriorPlan = {
  key: 'shop',
  name: 'Shop',
  wall: 3,
  rooms: [{ key: 'shopfloor', name: 'Shop floor', x: 0, y: 0, w: 10, h: 6, floor: 'boards', plaster: 0xf3ead8, panel: 0x86b8ae }],
  openings: [
    { kind: 'door', room: 'shopfloor', side: 'south', at: 5, width: 1 },
    { kind: 'window', room: 'shopfloor', side: 'north', at: 4.2, width: 1.6 },
    { kind: 'window', room: 'shopfloor', side: 'west', at: 3.7, width: 1.6 },
    { kind: 'window', room: 'shopfloor', side: 'east', at: 3.7, width: 1.6 },
    { kind: 'window', room: 'shopfloor', side: 'south', at: 1.6, width: 1.6 },
    { kind: 'window', room: 'shopfloor', side: 'south', at: 7.2, width: 1.6 },
  ],
  reserved: [],
}

const WOOD = 0x9a7048
const TOP = 0xb4875a
const DARK = 0x6e4c30
const SAGE = 0x7aa99f
const SAGE_LIGHT = 0x93bdb3
const BRASS = 0xb08d57
const CREAM = 0xf4ecdc
const AWNING = 0xc4574d
const LINEN = 0xe9e0cc
const JARS = [0xd9952f, 0xa8463c, 0x8a9a5a, 0xc9a874]
const PACKETS = [0xd9a3a8, 0xe2c36b, 0x8fb08a, 0xc27a4a, 0x8fa7bf, 0xe8d9b0, 0xb98fb0]
// The season's displays: the tile each stands on and how tall it is, as `assets/interiors/shop.py` builds them.
export const DISPLAYS = [
  { x: 5, tall: 0.5 },
  { x: 7, tall: 0.72 },
  { x: 9, tall: 0.5 },
]
const DISPLAY_Y = 2
const PIECE = 0.86

const hash = (k: number) => Math.abs(Math.sin(k * 127.1) * 43758.5) % 1
const tiles = (xs: number[], y: number): Point[] => xs.map((x) => ({ x, y }))

// Open shelves on the north wall, `x0` to `x1`, stocked for the whole year: sacks and big pots below, then pots and
// watering cans, jars of honey and preserves, tins of seed, and baskets on top.
function shelves(group: THREE.Group, f: Finishes, x0: number, x1: number, seed: number) {
  const boards = [0.1, 0.7, 1.3, 1.9, 2.5]
  for (const x of [x0 + 0.03, (x0 + x1) / 2, x1 - 0.03]) for (const z of [0.04, 0.42]) block(group, f.matte, DARK, [0.06, 2.54, 0.06], [x, 1.27, z], 0.015)
  for (const y of boards) block(group, f.matte, WOOD, [x1 - x0, 0.04, 0.46], [(x0 + x1) / 2, y, 0.23], 0.01)
  for (let x = x0 + 0.35, k = seed; x < x1 - 0.2; x += 0.62, k++) {
    if (k % 2) block(group, f.matte, 0xc9a874, [0.42, 0.44, 0.3], [x, 0.34, 0.24], 0.08)
    else pots(group, f, [x, 0.12, 0.24], 1.9)
  }
  for (let x = x0 + 0.25, k = seed; x < x1 - 0.15; x += 0.42, k++) {
    if (k % 4 === 1) wateringCan(group, f, x - 0.08, 0.72, 0.24)
    else if (k % 4 !== 2) pots(group, f, [x, 0.72, 0.24], 1.1, 1 + (k % 3))
  }
  for (let x = x0 + 0.18, k = seed; x < x1 - 0.1; x += 0.24, k++) {
    const tall = 0.16 + hash(k) * 0.08
    block(group, f.glossy, JARS[k % JARS.length], [0.15, tall, 0.15], [x, 1.32 + tall / 2, 0.24], 0.05)
    block(group, f.matte, CREAM, [0.16, 0.035, 0.16], [x, 1.33 + tall, 0.24], 0.012)
  }
  for (let x = x0 + 0.2, k = seed; x < x1 - 0.1; x += 0.3, k++) {
    const tall = 0.2 + hash(k + 7) * 0.12
    block(group, f.glossy, PACKETS[k % PACKETS.length], [0.24, tall, 0.2], [x, 1.92 + tall / 2, 0.24], 0.02)
    block(group, f.matte, CREAM, [0.16, 0.08, 0.005], [x, 1.94 + tall * 0.55, 0.342], 0.002)
  }
  for (let x = x0 + 0.45, k = 0; x < x1 - 0.3; x += 0.9, k++) {
    block(group, f.matte, 0xb08a55, [0.62, 0.26, 0.36], [x, 2.65, 0.24], 0.06)
    block(group, f.matte, 0x96713f, [0.64, 0.04, 0.37], [x, 2.76, 0.24], 0.02)
  }
}

// The counter along the west wall: sage panels under a timber top with an awning-striped valance, a brass scale, a
// wooden till, an open ledger, a bell, and a crate of seed packets.
function counter(group: THREE.Group, f: Finishes) {
  const [x0, x1, z] = [0, 3.95, 2.52]
  const front = z + 0.32
  block(group, f.matte, SAGE, [x1 - x0, 0.92, 0.62], [(x0 + x1) / 2, 0.5, z], 0.02)
  block(group, f.matte, DARK, [x1 - x0, 0.1, 0.56], [(x0 + x1) / 2, 0.05, z], 0.01)
  block(group, f.matte, TOP, [x1 - x0 + 0.04, 0.07, 0.72], [(x0 + x1) / 2, 0.995, z + 0.02], 0.02)
  for (let k = 0; k < 5; k++) block(group, f.matte, SAGE_LIGHT, [0.62, 0.5, 0.03], [0.42 + k * 0.78, 0.46, front], 0.02)
  for (let k = 0; k < 13; k++) block(group, f.matte, k % 2 ? CREAM : AWNING, [0.3, 0.16, 0.025], [0.15 + k * 0.3, 0.86, front + 0.03], 0.008)
  block(group, f.glossy, BRASS, [0.36, 0.06, 0.24], [0.55, 1.06, z], 0.02)
  block(group, f.glossy, BRASS, [0.05, 0.22, 0.05], [0.55, 1.18, z], 0.02)
  round(group, f.glossy, BRASS, [0.17, 0.12, 0.05], [0.55, 1.31, z], 20)
  block(group, f.matte, DARK, [0.5, 0.24, 0.36], [1.45, 1.15, z - 0.05], 0.03)
  block(group, f.matte, WOOD, [0.5, 0.06, 0.32], [1.45, 1.3, z - 0.07], 0.02).rotation.x = -0.25
  block(group, f.glossy, BRASS, [0.14, 0.035, 0.01], [1.45, 1.16, z + 0.135], 0.005)
  block(group, f.matte, 0x5a6f63, [0.56, 0.035, 0.38], [2.4, 1.045, z + 0.02], 0.01)
  for (const dx of [-0.13, 0.13]) block(group, f.matte, CREAM, [0.25, 0.02, 0.34], [2.4 + dx, 1.07, z + 0.02], 0.008).rotation.z = dx * 0.6
  round(group, f.glossy, BRASS, [0.025, 0.08, 0.09], [3.0, 1.075, z + 0.1], 18)
  block(group, f.matte, WOOD, [0.42, 0.18, 0.28], [3.5, 1.12, z - 0.04], 0.02)
  for (let k = 0; k < 6; k++)
    block(group, f.matte, PACKETS[(k + 2) % PACKETS.length], [0.11, 0.17, 0.02], [3.33 + k * 0.068, 1.25, z - 0.06 + (k % 2) * 0.05], 0.004).rotation.z = (k - 2.5) * 0.06
}

// A table of seed packets on a sloped rack under the north window, baskets of bulbs beneath.
function seedTable(group: THREE.Group, f: Finishes) {
  const [x0, x1] = [4.12, 5.88]
  block(group, f.matte, TOP, [x1 - x0, 0.06, 0.62], [5, 0.78, 0.33], 0.02)
  for (const x of [x0 + 0.06, x1 - 0.06]) for (const z of [0.08, 0.58]) block(group, f.matte, DARK, [0.06, 0.76, 0.06], [x, 0.38, z], 0.015)
  const rack = new THREE.Group()
  rack.position.set(5, 0.98, 0.3)
  rack.rotation.x = -0.55
  block(rack, f.matte, WOOD, [1.6, 0.5, 0.04], [0, 0, 0], 0.01)
  for (let r = 0; r < 3; r++) {
    block(rack, f.matte, DARK, [1.6, 0.03, 0.06], [0, -0.2 + r * 0.16, 0.04], 0.01)
    for (let c = 0; c < 7; c++) block(rack, f.matte, PACKETS[(r * 3 + c) % PACKETS.length], [0.17, 0.15, 0.015], [-0.66 + c * 0.22, -0.13 + r * 0.16, 0.035], 0.004)
  }
  group.add(rack)
  for (const [x, color] of [[4.55, 0xc9a26b], [5.45, 0xa9744a]] as const) {
    block(group, f.matte, 0xb08a55, [0.6, 0.26, 0.42], [x, 0.18, 0.34], 0.06)
    for (let k = 0; k < 6; k++) block(group, f.matte, color, [0.13, 0.11, 0.13], [x - 0.18 + (k % 3) * 0.18, 0.33, 0.27 + Math.floor(k / 3) * 0.15], 0.05)
  }
}

// A timber crate under a linen cloth, for one of the season's pieces.
function display(group: THREE.Group, f: Finishes, x: number, tall: number) {
  const [cx, cz] = [x + 0.5, DISPLAY_Y + 0.5]
  block(group, f.matte, WOOD, [0.82, tall, 0.82], [cx, tall / 2, cz], 0.02)
  for (let k = 1; k < 3; k++) block(group, f.matte, DARK, [0.83, 0.02, 0.83], [cx, (tall * k) / 3, cz], 0.005)
  block(group, f.matte, LINEN, [0.9, 0.03, 0.9], [cx, tall + 0.015, cz], 0.01)
  block(group, f.matte, LINEN, [0.9, 0.18, 0.02], [cx, tall - 0.07, cz + 0.45], 0.008)
  block(group, f.matte, 0x8fa38a, [0.9, 0.035, 0.022], [cx, tall - 0.12, cz + 0.452], 0.006)
  block(group, f.matte, CREAM, [0.2, 0.13, 0.015], [cx + 0.22, tall + 0.08, cz + 0.4], 0.004).rotation.x = -0.3
}

// A pendant lamp on a cord from the ceiling, its enamel cap over a lit shade.
function pendant(group: THREE.Group, f: Finishes, glows: Glows, x: number, z: number) {
  round(group, f.glossy, 0x2e2a28, [0.008, 0.008, 0.5], [x, 2.78, z], 6)
  round(group, f.glossy, 0x4f6b5a, [0.05, 0.09, 0.08], [x, 2.52, z], 16)
  const shade = new THREE.Mesh(tinted('shop-shade', 0xffffff, () => new THREE.CylinderGeometry(0.09, 0.24, 0.18, 22, 1, true)), glows.shade)
  shade.position.set(x, 2.39, z)
  group.add(shade)
}

// A slate on the east wall, chalked in lines.
function chalkboard(group: THREE.Group, f: Finishes) {
  const face = faceOf(SHOP.rooms[0], 'east')
  block(group, f.matte, DARK, sizeOn(face, 1.3, 0.9, 0.04), onFace(face, 1.55, 1.75, 0.02), 0.015)
  block(group, f.matte, 0x3b4340, sizeOn(face, 1.16, 0.76, 0.02), onFace(face, 1.55, 1.75, 0.04), 0.005)
  for (let k = 0; k < 5; k++)
    block(group, f.matte, 0xd9d6cc, sizeOn(face, 0.4 + hash(k + 3) * 0.5, 0.025, 0.005), onFace(face, 1.25 + hash(k) * 0.15, 2.0 - k * 0.12, 0.052), 0.004)
}

// A runner from the door to the displays, a mat inside the door, an olive in a big pot and a stack of baskets.
function floorThings(group: THREE.Group, f: Finishes) {
  block(group, f.matte, 0xb7765a, [1.1, 0.02, 2.2], [5.5, 0.06, 4.2], 0.01)
  for (let k = 0; k < 7; k++) block(group, f.matte, k % 2 ? 0xc98c6c : 0xe3d4b5, [1.04, 0.022, 0.09], [5.5, 0.062, 3.3 + k * 0.3], 0.005)
  block(group, f.matte, 0x9c7a4c, [0.9, 0.025, 0.5], [5.5, 0.064, 5.6], 0.01)
  round(group, f.matte, 0xc0704a, [0.3, 0.22, 0.5], [9.5, 0.3, 5.45], 20)
  round(group, f.matte, 0x6e4c30, [0.03, 0.04, 0.9], [9.5, 0.95, 5.45], 8)
  for (const [dx, dy, dz, r] of [[0, 1.55, 0, 0.32], [-0.22, 1.35, 0.1, 0.24], [0.22, 1.4, -0.05, 0.26], [0.05, 1.8, 0.05, 0.2]] as const)
    block(group, f.matte, dx ? 0x7d8f5a : 0x6f8350, [r * 2, r * 1.6, r * 2], [9.5 + dx, dy, 5.45 + dz], r * 0.9)
  for (let k = 0; k < 3; k++) {
    block(group, f.matte, 0xb08a55, [0.62 - k * 0.08, 0.2, 0.5 - k * 0.06], [0.45, 0.12 + k * 0.2, 5.45], 0.06)
    block(group, f.matte, 0x96713f, [0.64 - k * 0.08, 0.035, 0.52 - k * 0.06], [0.45, 0.21 + k * 0.2, 5.45], 0.015)
  }
}

function built(group: THREE.Group, f: Finishes, glows: Glows) {
  shelves(group, f, 0.08, 3.92, 0)
  shelves(group, f, 6.08, 9.92, 3)
  counter(group, f)
  seedTable(group, f)
  for (const { x, tall } of DISPLAYS) display(group, f, x, tall)
  chalkboard(group, f)
  floorThings(group, f)
  for (const [x, z] of [[2, 2.5], [7.5, 2.5]]) pendant(group, f, glows, x, z)
}

// The shelves, counter, seed table, the season's displays, the chalkboard, rugs, the potted tree and the pendant lamps.
// They are authored, and built here in code only while the authored file cannot be had.
export function furnishShop(_level: number, f: Finishes, glows: Glows): Fixtures {
  const group = new THREE.Group()
  const parts = roomParts('shop')
  if (parts) group.add(...authoredFittings(parts, [''], f, glows))
  else built(group, f, glows)
  const opens: Opens = { kind: 'shop' }
  return {
    group,
    flames: null,
    lamps: [new THREE.Vector3(2, 2.25, 2.5), new THREE.Vector3(7.5, 2.25, 2.5)],
    fire: null,
    blocked: [
      ...tiles([0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0),
      ...tiles([0, 1, 2, 3], 1),
      ...tiles([0, 1, 2, 3], DISPLAY_Y),
      ...DISPLAYS.map(({ x }) => ({ x, y: DISPLAY_Y })),
      { x: 9, y: 5 },
      { x: 0, y: 5 },
    ],
    stations: [
      { at: { x: 2, y: 3 }, by: [...tiles([0, 1, 2, 3], 0), ...tiles([0, 1, 2, 3], 1), ...tiles([0, 1, 2, 3], DISPLAY_Y)], opens },
      { at: { x: 5, y: 1 }, by: tiles([4, 5], 0), opens },
      { at: { x: 7, y: 1 }, by: tiles([6, 7, 8, 9], 0), opens },
    ],
  }
}

// The season's pieces, one to a display.
export const stockOf = (farm: FarmOut, season: Season) =>
  farm.catalogue.filter((item) => item.season === season).map(({ key }) => key).slice(0, DISPLAYS.length)

// Each piece stands on its display; walking up to it opens the shop on it.
export function displayShop(keys: string[], f: Finishes): { group: THREE.Group; stations: Station[] } {
  const group = new THREE.Group()
  const stations = keys.map((key, k): Station => {
    const { x, tall } = DISPLAYS[k]
    const mesh = new THREE.Mesh(miniature(key, PIECE), f.matte)
    mesh.position.set(x + 0.5, tall + 0.03, DISPLAY_Y + 0.5)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
    return { at: { x, y: DISPLAY_Y + 1 }, by: [{ x, y: DISPLAY_Y }], opens: { kind: 'shop', focus: [key] } }
  })
  return { group, stations }
}
