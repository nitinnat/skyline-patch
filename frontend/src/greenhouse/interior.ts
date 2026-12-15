import * as THREE from 'three'
import type { FarmOut } from '../api/types'
import { merged } from '../farm/farmModels'
import type { Point } from '../farm/grid'
import type { InteriorPlan, Opens, Station } from '../interior/plan'
import type { Fixtures, Glows } from '../interior/registry'
import { pots, round, wateringCan } from '../interior/shed'
import { authoredFittings, roomParts } from '../interior/roomModels'
import { block, CUT, type Finishes } from '../interior/shell'
import { SEASONS, type Season } from '../world/season'
import { greenhouseGlass } from './glass'
import { glasshouse } from './glasshouse'
import { farmOutside } from './outside'
import { type Tag, trayTags } from './tags'
import { box, seedTray, TRAY, type TrayLook } from './trays'

const BRICK = 0xa86a4f

// The greenhouse inside: a brick floor, and a brick knee wall under glass walls and a glass roof, with the farm outside
// showing through. Slatted benches run round three walls holding the seed trays, the aisle down the middle from the
// door. A phone frames it whole, so no tray is ever cut off at the edge of the view.
export const GREENHOUSE: InteriorPlan = {
  key: 'greenhouse',
  name: 'Greenhouse',
  wall: 3,
  rooms: [{ key: 'glasshouse', name: 'Greenhouse', x: 0, y: 0, w: 7, h: 5, floor: 'bricks', lining: 'glass', plaster: BRICK, panel: BRICK }],
  openings: [{ kind: 'door', room: 'glasshouse', side: 'south', at: 3, width: 1 }],
  reserved: [],
  whole: true,
}

const WOOD = 0xa07a52
const SLAT = 0xb98d5f
const DARK = 0x6e4c30
const IRON = 0x3c3834
const LEAVES = [0x6f9d4f, 0x86b05e, 0x5d8a44]
const STAKE = 0xf1ece0
const PACKETS = [0xd9534f, 0xf2c230, 0x6f9d4f, 0x8e6bbf, 0xe8873a]
const BURLAP = 0xb89a6a
const TWINE = 0x8a6a45
export const BENCH_TOP = 0.82
const BENCH_DEEP = 0.95
const BENCH_IN = 0.045 + BENCH_DEEP / 2
const EAVE = 2.45
const RIDGE = 3.45
// The glass stands on the middle of the knee wall, half its thickness outside the floor.
const OUT = 0.15
// Trays are drawn much larger inside, where they are what the room is for: a tray fills most of a bench's depth.
const TRAY_SCALE = 1.8
const BACK = 7 - BENCH_IN

// How far into the room he stands to tend a back tray: out in the aisle, so he never stands between the camera and the
// tray or its tag.
const AISLE = 2.8
const aisle = (x: number) => ({ x: x + 0.5, z: AISLE })

// Where each bench slot holds its tray, by slot: four along the north wall, two down the west and two down the east,
// those turned to run along their wall. `by` is the bench the slot takes, `at` the tile he tends it from, and `stand`
// where he stands for a back tray.
const SLOTS: { x: number; z: number; turn: number; by: Point[]; at: Point; stand?: Station['stand'] }[] = [
  { x: 0.98, z: BENCH_IN, turn: 0, by: [{ x: 0, y: 0 }, { x: 1, y: 0 }], at: { x: 1, y: 1 }, stand: aisle(1) },
  { x: 2.66, z: BENCH_IN, turn: 0, by: [{ x: 2, y: 0 }, { x: 3, y: 0 }], at: { x: 2, y: 1 }, stand: aisle(2) },
  { x: 4.34, z: BENCH_IN, turn: 0, by: [{ x: 4, y: 0 }], at: { x: 4, y: 1 }, stand: aisle(4) },
  { x: 6.02, z: BENCH_IN, turn: 0, by: [{ x: 5, y: 0 }, { x: 6, y: 0 }], at: { x: 5, y: 1 }, stand: aisle(5) },
  { x: BENCH_IN, z: 1.86, turn: Math.PI / 2, by: [{ x: 0, y: 1 }, { x: 0, y: 2 }], at: { x: 1, y: 2 } },
  { x: BENCH_IN, z: 3.54, turn: Math.PI / 2, by: [{ x: 0, y: 3 }], at: { x: 1, y: 3 } },
  { x: BACK, z: 1.86, turn: Math.PI / 2, by: [{ x: 6, y: 1 }, { x: 6, y: 2 }], at: { x: 5, y: 2 } },
  { x: BACK, z: 3.54, turn: Math.PI / 2, by: [{ x: 6, y: 3 }], at: { x: 5, y: 3 } },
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

// A basket of trailing leaves hung on a chain from the roof over the bench.
function basket(group: THREE.Group, f: Finishes, x: number, z: number) {
  block(group, f.matte, IRON, [0.015, 0.5, 0.015], [x, 2.42, z], 0.006)
  round(group, f.matte, 0x8a6a45, [0.17, 0.11, 0.14], [x, 2.12, z], 12)
  LEAVES.forEach((color, k) => {
    const turn = (k / LEAVES.length) * Math.PI * 2
    for (let drop = 0; drop < 3; drop++)
      block(group, f.matte, color, [0.11, 0.09, 0.07], [x + Math.sin(turn) * 0.15, 2.14 - drop * 0.13, z + Math.cos(turn) * 0.15], 0.03).rotation.y = turn + drop
  })
}

// A shallow wooden box of seed packets standing on end, leaning toward `facing` along x.
function seedBox(group: THREE.Group, f: Finishes, x: number, y: number, z: number, facing: number) {
  block(group, f.matte, WOOD, [0.3, 0.09, 0.42], [x, y + 0.045, z], 0.01)
  PACKETS.forEach((color, k) => {
    const packet = block(group, f.matte, color, [0.018, 0.22, 0.15], [x - facing * (0.08 - k * 0.04), y + 0.16, z + (k % 2 ? 0.05 : -0.05)], 0.004)
    packet.rotation.z = facing * (0.12 + 0.04 * k)
  })
}

// A burlap sack of potting mix, slumped and tied at the neck.
function sack(group: THREE.Group, f: Finishes, x: number, y: number, z: number) {
  round(group, f.matte, BURLAP, [0.15, 0.19, 0.3], [x, y + 0.15, z], 12)
  round(group, f.matte, BURLAP, [0.06, 0.14, 0.1], [x, y + 0.35, z], 10)
  round(group, f.matte, TWINE, [0.065, 0.065, 0.025], [x, y + 0.33, z], 10)
}

// A pendant lamp hung from the ridge over the aisle: its cord and a shade that lights up in the evening.
function pendant(group: THREE.Group, f: Finishes, glows: Glows, x: number, z: number) {
  block(group, f.matte, IRON, [0.012, RIDGE - 2.5, 0.012], [x, (RIDGE + 2.5) / 2, z], 0.005)
  round(group, glows.shade, 0xffffff, [0.06, 0.2, 0.16], [x, 2.42, z], 16)
}

// A grow light over the back bench: a slim bar on two wires, lit in the evening.
function growLight(group: THREE.Group, f: Finishes, glows: Glows, x: number) {
  block(group, glows.shade, 0xffffff, [1.3, 0.035, 0.09], [x, 1.85, BENCH_IN], 0.01)
  for (const end of [-0.55, 0.55]) block(group, f.matte, IRON, [0.008, 0.8, 0.008], [x + end, 2.27, BENCH_IN], 0.003)
}

// The frame and glass built in code, while the authored file cannot be had.
function builtGlazing(f: Finishes, glass: THREE.Material) {
  const frame = new THREE.Group()
  const panes = new THREE.Group()
  const [room] = GREENHOUSE.rooms
  glasshouse(frame, panes, f.matte, glass, {
    w: room.w + 2 * OUT,
    d: room.h + 2 * OUT,
    knee: CUT,
    eave: EAVE,
    ridge: RIDGE,
    wall: 2 * OUT,
    doorX: 0,
    door: 1,
    doorTop: 2.3,
    floor: 0,
    cutaway: true,
  })
  for (const part of [frame, panes]) part.position.set(room.w / 2, 0, room.h / 2)
  const glazing = merged(frame)
  glazing.add(...merged(panes).children)
  return glazing
}

// The benches, pots, baskets, lamps and the frame and glass over them. They are authored, and built here in code only
// while the authored file cannot be had.
export function furnishGreenhouse(_level: number, f: Finishes, glows: Glows): Fixtures {
  const group = new THREE.Group()
  const glass = greenhouseGlass(CUT, 0.06)
  const parts = roomParts('greenhouse')
  const glazing = parts ? new THREE.Group().add(...authoredFittings(parts, ['Glazing'], f, glows, glass)) : builtGlazing(f, glass)
  glazing.traverse((part) => (part.raycast = () => {}))
  if (parts) group.add(...authoredFittings(parts, [''], f, glows, glass))
  else built(group, f, glows)
  return {
    group,
    flames: null,
    glazing,
    lamps: [new THREE.Vector3(2.3, 2.3, 2.5), new THREE.Vector3(4.7, 2.3, 2.5)],
    fire: null,
    blocked: [...SLOTS.flatMap(({ by }) => by), { x: 0, y: 4 }, { x: 6, y: 4 }],
    stations: [],
  }
}

function built(group: THREE.Group, f: Finishes, glows: Glows) {
  bench(group, f, 3.5, BENCH_IN, 6.6, BENCH_DEEP)
  for (const x of [BENCH_IN, BACK]) bench(group, f, x, 2.7, BENCH_DEEP, 3.3)
  for (const [x, z] of [[1.6, 0.44], [5.1, 0.42]] as const) pots(group, f, [x, 0.27, z], 1.3, 3)
  block(group, f.matte, WOOD, [0.62, 0.4, 0.5], [0.42, 0.2, 4.64], 0.015)
  seedBox(group, f, 0.42, 0.4, 4.64, 1)
  wateringCan(group, f, 1.12, 0, 4.6)
  sack(group, f, 6.02, 0, 4.62)
  for (const [x, z, stack] of [[1.0, 1.45, 3], [1.0, 3.05, 2], [6.0, 2.0, 4], [6.0, 3.45, 2]] as const) pots(group, f, [x, 0, z], 1.3, stack)
  round(group, f.matte, 0x5b6e64, [0.27, 0.25, 0.8], [6.6, 0.4, 4.68], 20)
  round(group, f.glossy, 0x2e3a35, [0.26, 0.26, 0.02], [6.6, 0.79, 4.68], 20)
  for (const [x, z] of [[0.55, 0.55], [6.45, 0.55]] as const) basket(group, f, x, z)
  for (const x of [2.3, 4.7]) pendant(group, f, glows, x, 2.5)
  for (const x of [1.85, 5.15]) growLight(group, f, glows, x)
}

type Shown = (TrayLook & { id: number; names: string[] }) | null

// What each bench slot holds, in slot order, the tray on it as it is drawn or nothing, and then the season outside.
export const traysIn = ({ greenhouse }: FarmOut, season: Season) => [
  ...SLOTS.map((_, slot) => {
    const tray = greenhouse.trays.find((on) => on.slot === slot)
    const shown: Shown = tray ? {
      id: tray.id,
      slot,
      cells: greenhouse.cells,
      columns: greenhouse.columns,
      sowings: tray.sowings.map(({ first_cell, cells, phase, growth, category }) => ({ first_cell, cells, phase, growth, category })),
      names: tray.sowings.map(({ name }) => name),
    } : null
    return JSON.stringify(shown)
  }),
  season,
]

// The trays on the benches, each with a tag naming what is sown in it, a station at every slot (one with a tray opens
// the greenhouse at that tray), and the farm outside the glass in its season. Each tag stands on a stake, a back bench
// one raised behind its tray and a side bench one at its tray's near end.
export function displayGreenhouse(keys: string[], f: Finishes): { group: THREE.Group; stations: Station[] } {
  const group = new THREE.Group()
  const tags: Tag[] = []
  const stations = SLOTS.map(({ x, z, turn, by, at, stand }, slot) => {
    const shown: Shown = JSON.parse(keys[slot])
    if (shown) {
      seedTray(group, f.matte, shown, [x, BENCH_TOP + 0.018, z], turn).scale.setScalar(TRAY_SCALE)
      if (shown.names.length) {
        const [sx, sz, tall] = turn
          ? [x + Math.sign(3.5 - x) * 0.12, z + (TRAY.across * TRAY_SCALE) / 2 + 0.02, 0.3]
          : [x, z - (TRAY.deep * TRAY_SCALE) / 2 + 0.02, 0.55]
        box(group, f.matte, STAKE, [0.03, tall, 0.02], [sx, BENCH_TOP + tall / 2, sz])
        tags.push({ names: shown.names, at: [sx, BENCH_TOP + tall, sz] })
      }
    }
    const opens: Opens = shown ? { kind: 'greenhouse', tray: shown.id } : { kind: 'greenhouse' }
    return { at, by, opens, stand }
  })
  if (tags.length) group.add(trayTags(tags))
  farmOutside(group, f.matte, SEASONS.find((season) => season === keys[SLOTS.length]) ?? 'summer')
  return { group, stations }
}
