import * as THREE from 'three'
import type { FarmOut } from '../api/types'
import type { Point } from '../farm/grid'
import type { InteriorPlan, Opens, Station } from '../interior/plan'
import type { Fixtures, Glows } from '../interior/registry'
import { pots, round, wateringCan } from '../interior/shed'
import { block, faceOf, type Finishes, onFace, turnOf } from '../interior/shell'
import { mistOnGlass } from '../interior/windowWeather'
import { seedTray, type TrayLook } from './trays'

// The greenhouse inside: a brick floor, a knee wall of brick under glass on every side, and slatted benches round three
// walls holding the seed trays, the aisle down the middle from the door. The air is warm and damp, so the glass mists.
export const GREENHOUSE: InteriorPlan = {
  key: 'greenhouse',
  name: 'Greenhouse',
  wall: 3,
  rooms: [{ key: 'glasshouse', name: 'Greenhouse', x: 0, y: 0, w: 7, h: 5, floor: 'bricks', plaster: 0xf1f3ee, panel: 0xa86a4f }],
  openings: [
    { kind: 'door', room: 'glasshouse', side: 'south', at: 3, width: 1 },
    ...[0.25, 2.5, 4.75].map((at) => ({ kind: 'window' as const, room: 'glasshouse', side: 'north' as const, at, width: 2 })),
    ...(['west', 'east'] as const).flatMap((side) =>
      [0.3, 2.7].map((at) => ({ kind: 'window' as const, room: 'glasshouse', side, at, width: 2 })),
    ),
  ],
  reserved: [],
}

const WOOD = 0xa07a52
const SLAT = 0xb98d5f
const DARK = 0x6e4c30
const IRON = 0x3c3834
const LEAVES = [0x6f9d4f, 0x86b05e, 0x5d8a44]
const BENCH_TOP = 0.82
const SILL = 1.1
const LINTEL = 2.45

// Where each bench slot holds its tray, by slot: four along the north wall, two down the west and two down the east,
// those turned to run along their wall. `by` is the bench the slot takes, `at` where he stands to tend it.
const SLOTS: { x: number; z: number; turn: number; by: Point[]; at: Point }[] = [
  { x: 1.0, z: 0.34, turn: 0, by: [{ x: 0, y: 0 }, { x: 1, y: 0 }], at: { x: 1, y: 1 } },
  { x: 2.65, z: 0.34, turn: 0, by: [{ x: 2, y: 0 }, { x: 3, y: 0 }], at: { x: 2, y: 1 } },
  { x: 4.3, z: 0.34, turn: 0, by: [{ x: 4, y: 0 }], at: { x: 4, y: 1 } },
  { x: 5.95, z: 0.34, turn: 0, by: [{ x: 5, y: 0 }, { x: 6, y: 0 }], at: { x: 5, y: 1 } },
  { x: 0.34, z: 1.65, turn: Math.PI / 2, by: [{ x: 0, y: 1 }, { x: 0, y: 2 }], at: { x: 1, y: 2 } },
  { x: 0.34, z: 3.2, turn: Math.PI / 2, by: [{ x: 0, y: 3 }], at: { x: 1, y: 3 } },
  { x: 6.66, z: 1.65, turn: Math.PI / 2, by: [{ x: 6, y: 1 }, { x: 6, y: 2 }], at: { x: 5, y: 2 } },
  { x: 6.66, z: 3.2, turn: Math.PI / 2, by: [{ x: 6, y: 3 }], at: { x: 5, y: 3 } },
]
export const BENCH_SLOTS = SLOTS.length

// A slatted bench `long` along x and `deep` along z, centred at x, z, with a slatted shelf below holding spare pots.
function bench(group: THREE.Group, f: Finishes, x: number, z: number, long: number, deep: number) {
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) block(group, f.matte, DARK, [0.06, BENCH_TOP, 0.06], [x + dx * (long / 2 - 0.05), BENCH_TOP / 2, z + dz * (deep / 2 - 0.05)], 0.01)
  const slats = 5
  for (let k = 0; k < slats; k++) {
    const along = long > deep
    const offset = -0.5 + (k + 0.5) / slats
    block(group, f.matte, SLAT, along ? [long, 0.035, deep / slats - 0.02] : [long / slats - 0.02, 0.035, deep], along ? [x, BENCH_TOP, z + offset * deep] : [x + offset * long, BENCH_TOP, z], 0.008)
  }
  block(group, f.matte, WOOD, [long - 0.1, 0.03, deep - 0.1], [x, 0.24, z], 0.008)
}

// A basket of trailing leaves hung on a chain over the bench.
function basket(group: THREE.Group, f: Finishes, x: number, z: number) {
  block(group, f.matte, IRON, [0.015, 0.5, 0.015], [x, 2.6, z], 0.006)
  round(group, f.matte, 0x8a6a45, [0.17, 0.11, 0.14], [x, 2.3, z], 12)
  LEAVES.forEach((color, k) => {
    const turn = (k / LEAVES.length) * Math.PI * 2
    for (let drop = 0; drop < 3; drop++)
      block(group, f.matte, color, [0.11, 0.09, 0.07], [x + Math.sin(turn) * 0.15, 2.32 - drop * 0.13, z + Math.cos(turn) * 0.15], 0.03).rotation.y = turn + drop
  })
}

// A pendant lamp over the aisle: its cord and a shade that lights up in the evening.
function pendant(group: THREE.Group, f: Finishes, glows: Glows, x: number, z: number) {
  block(group, f.matte, IRON, [0.012, 0.5, 0.012], [x, 2.75, z], 0.005)
  round(group, glows.shade, 0xffffff, [0.06, 0.2, 0.16], [x, 2.42, z], 16)
}

// Mist on the inside of every pane the camera sees through: the walls behind the benches.
function mist(group: THREE.Group) {
  const material = new THREE.MeshBasicMaterial({ map: mistOnGlass(), transparent: true, opacity: 0.85, depthWrite: false })
  const [room] = GREENHOUSE.rooms
  for (const opening of GREENHOUSE.openings) {
    if (opening.kind !== 'window') continue
    const face = faceOf(room, opening.side)
    const along = opening.side === 'north' ? room.x : room.y
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(opening.width, LINTEL - SILL), material)
    pane.position.set(...onFace(face, along + opening.at + opening.width / 2, (SILL + LINTEL) / 2, -0.15))
    pane.rotation.y = turnOf(face)
    group.add(pane)
  }
}

export function furnishGreenhouse(_level: number, f: Finishes, glows: Glows): Fixtures {
  const group = new THREE.Group()
  bench(group, f, 3.5, 0.34, 6.6, 0.6)
  for (const x of [0.34, 6.66]) bench(group, f, x, 2.4, 0.6, 2.7)
  for (const [x, z] of [[1.6, 0.3], [5.1, 0.28]] as const) pots(group, f, [x, 0.27, z], 1.3, 3)
  pots(group, f, [0.3, 0.27, 2.9], 1.3, 2)
  wateringCan(group, f, 0.3, 0.05, 4.45)
  round(group, f.matte, 0x5b6e64, [0.3, 0.27, 0.8], [6.55, 0.4, 4.45], 20)
  round(group, f.glossy, 0x2e3a35, [0.29, 0.29, 0.02], [6.55, 0.79, 4.45], 20)
  for (const [x, z] of [[0.55, 0.55], [6.45, 0.55]] as const) basket(group, f, x, z)
  for (const x of [2.3, 4.7]) pendant(group, f, glows, x, 2.3)
  mist(group)
  return {
    group,
    flames: null,
    lamps: [new THREE.Vector3(2.3, 2.3, 2.3), new THREE.Vector3(4.7, 2.3, 2.3)],
    fire: null,
    blocked: [...SLOTS.flatMap(({ by }) => by), { x: 0, y: 4 }, { x: 6, y: 4 }],
    stations: [],
  }
}

type Shown = (TrayLook & { id: number }) | null

// What each bench slot holds, in slot order: the tray on it as it is drawn, or nothing.
export const traysIn = ({ greenhouse }: FarmOut) =>
  SLOTS.map((_, slot) => {
    const tray = greenhouse.trays.find((on) => on.slot === slot)
    const shown: Shown = tray ? {
      id: tray.id,
      slot,
      cells: greenhouse.cells,
      columns: greenhouse.columns,
      sowings: tray.sowings.map(({ first_cell, cells, phase, growth, category }) => ({ first_cell, cells, phase, growth, category })),
    } : null
    return JSON.stringify(shown)
  })

// The trays on the benches, and a station at every slot: one with a tray opens the greenhouse at that tray.
export function displayGreenhouse(keys: string[], f: Finishes): { group: THREE.Group; stations: Station[] } {
  const group = new THREE.Group()
  const stations = keys.map((key, slot) => {
    const shown: Shown = JSON.parse(key)
    const { x, z, turn, by, at } = SLOTS[slot]
    if (shown) seedTray(group, f.matte, shown, [x, BENCH_TOP + 0.018, z], turn)
    const opens: Opens = shown ? { kind: 'greenhouse', tray: shown.id } : { kind: 'greenhouse' }
    return { at, by, opens }
  })
  return { group, stations }
}
