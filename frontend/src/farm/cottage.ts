import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Season } from '../world/season'
import {
  cylinder,
  DARK_WOOD,
  door,
  geo,
  type Glow,
  merged,
  METAL,
  paint,
  part,
  roof,
  rounded,
  TINT,
  tinted,
  wallLamp,
  window,
} from './farmModels'
import type { PlannedBuilding } from './farmPlan'

export interface HomeLook {
  level: number
  season: Season
}

// The cottage in its own frame: the middle of its floor at the origin and the front wall at z = front.
interface Frame {
  w: number
  d: number
  top: number
  front: number
  door: number
}

const BASE = 0.22
const WALL = 2.1
const RISE = 1.35
const EAVE = 0.28
const PLASTER = 0xf1e4cc
const TILE = 0xb8553e
const SAGE = 0x7b9478
const SAGE_DARK = 0x617a5f
const PLANK = 0xa9814f
const STONES = [0xa39d92, 0x8f8a80, 0xb7b1a5, 0x827d74]
const LAMP_AT = { x: 0.62, y: 2.05 }
const CHIMNEY = { x: 1.6, z: 0.15, top: 4.25 }

const BOXES: Record<Season, { leaves: number[]; blooms: number[] }> = {
  spring: { leaves: [0x6fa84a, 0x86bc58], blooms: [0xf4a6c0, 0xfaf4ea, 0xf6d04d] },
  summer: { leaves: [0x4f8f3e, 0x62a24a], blooms: [0xd9473f, 0xe8645a, 0xfaf4ea] },
  autumn: { leaves: [0x5f7a34, 0x748a3a], blooms: [0xe8892e, 0xd9a23a, 0xb8462a] },
  winter: { leaves: [0x2f5e3e, 0x3c6e48], blooms: [0xc0392b, 0xfaf4ea] },
}

const frameOf = ({ w, d, door }: PlannedBuilding): Frame => ({ w: w - 0.3, d: d - 0.6, top: BASE + WALL, front: (d - 0.6) / 2, door })

// Where the top of the front roof slope is, z feet in front of the ridge.
const roofAt = ({ d, top }: Frame, z: number) => top + RISE * (1 - z / (d / 2 + EAVE)) + 0.1

// A painted box or cylinder in the one tinted material, so the upgrades' many paints cost no draws of their own.
const board = (w: number, h: number, d: number, r: number, color: number) =>
  tinted(`board-${w}-${h}-${d}-${r}`, color, () => new RoundedBoxGeometry(w, h, d, 2, r))
const drum = (top: number, bottom: number, h: number, color: number) =>
  tinted(`drum-${top}-${bottom}-${h}`, color, () => new THREE.CylinderGeometry(top, bottom, h, 12))
const bud = (r: number, color: number) => tinted(`bud-${r}`, color, () => new THREE.SphereGeometry(r, 10, 8))
const stone = (w: number, h: number, color: number) =>
  tinted(`stone-${w}-${h}`, color, () => new RoundedBoxGeometry(w, h, 0.07, 1, 0.025))

// A little spread that is the same on every build.
const jitter = (k: number, spread: number) => (((k * 7919) % 13) / 12 - 0.5) * spread

function base(group: THREE.Group, frame: Frame, glow: Glow, level: number) {
  const { w, d, top, front, door: x0 } = frame
  part(group, rounded(w + 0.2, BASE, d + 0.2, 0.06), paint(0x9c958a), 0, BASE / 2, 0)
  part(group, rounded(w, WALL, d, 0.08), paint(PLASTER), 0, BASE + WALL / 2, 0)
  roof(group, w, d, RISE, TILE, PLASTER, top)
  door(group, x0, front, BASE)
  const glass = level >= 3 ? glow.hearth : glow.window
  window(group, glass, x0 - 1.45, 1.5, front)
  window(group, glass, x0 + 1.45, 1.5, front)
  if (level < 2) wallLamp(group, glow, x0 + LAMP_AT.x, LAMP_AT.y, front)
  glow.light(group, x0 + LAMP_AT.x, LAMP_AT.y, front + 0.7, 9, 9)
}

function shutter(group: THREE.Group, x: number, front: number) {
  part(group, board(0.28, 0.84, 0.04, 0.012, SAGE), TINT, x, 1.5, front + 0.03)
  for (const dy of [-0.28, 0.28]) part(group, board(0.24, 0.06, 0.03, 0.01, SAGE_DARK), TINT, x, 1.5 + dy, front + 0.06)
  part(group, board(0.035, 0.62, 0.03, 0.01, SAGE_DARK), TINT, x, 1.5, front + 0.06).rotation.z = 0.36
}

function flowerBox(group: THREE.Group, x: number, front: number, { leaves, blooms }: (typeof BOXES)[Season]) {
  const y = 0.98
  part(group, board(0.98, 0.2, 0.24, 0.03, SAGE), TINT, x, y, front + 0.14)
  for (const out of [-0.36, 0.36]) part(group, board(0.05, 0.14, 0.14, 0.01, SAGE_DARK), TINT, x + out, y - 0.15, front + 0.08)
  const soil = tinted('box-soil', 0x4a3426, () => new RoundedBoxGeometry(0.9, 0.03, 0.18, 1, 0.01))
  part(group, soil, TINT, x, y + 0.095, front + 0.14, false)
  for (let k = 0; k < 6; k++)
    part(group, bud(0.085, leaves[k % 2]), TINT, x - 0.39 + k * 0.156, y + 0.15, front + 0.11 + (k % 2) * 0.05, false).scale.y = 0.75
  for (let k = 0; k < 11; k++) {
    const r = blooms.length < 3 ? 0.03 : 0.042
    const at = [x - 0.42 + k * 0.084 + jitter(k, 0.03), y + 0.21 + (k % 3) * 0.025, front + 0.1 + ((k * 7) % 3) * 0.045] as const
    part(group, bud(r, blooms[k % blooms.length]), TINT, ...at, false)
  }
  for (let k = 0; k < 4; k++)
    for (const [dy, dz] of [[-0.02, 0.27], [-0.1, 0.275], [-0.17, 0.27]])
      part(group, bud(0.034, leaves[1]), TINT, x - 0.38 + k * 0.25 + jitter(k, 0.06), y + dy - (k % 2) * 0.03, front + dz, false)
}

// Painted board shutters either side of both front windows and a box of the season's flowers under each.
function windowBoxes(group: THREE.Group, { front, door: x0 }: Frame, _glow: Glow, season: Season) {
  for (const side of [-1, 1]) {
    const x = x0 + side * 1.45
    for (const out of [-0.6, 0.6]) shutter(group, x + out, front)
    flowerBox(group, x, front, BOXES[season])
  }
}

function bench(group: THREE.Group, x: number, front: number) {
  part(group, rounded(0.9, 0.05, 0.22, 0.015), paint(PLANK, 0.8), x, 0.4, front + 0.17)
  part(group, rounded(0.9, 0.16, 0.035, 0.012), paint(PLANK, 0.8), x, 0.62, front + 0.05).rotation.x = -0.1
  for (const dx of [-0.38, 0.38]) {
    part(group, rounded(0.05, 0.38, 0.05, 0.01), paint(DARK_WOOD), x + dx, 0.2, front + 0.24)
    part(group, rounded(0.05, 0.72, 0.05, 0.01), paint(DARK_WOOD), x + dx, 0.36, front + 0.06)
  }
  part(group, tinted('cushion', 0xc77a5a, () => new RoundedBoxGeometry(0.34, 0.07, 0.19, 2, 0.03)), TINT, x - 0.2, 0.46, front + 0.17)
  const blanket = part(group, tinted('blanket', 0xe8dcc0, () => new RoundedBoxGeometry(0.26, 0.05, 0.2, 2, 0.02)), TINT, x + 0.22, 0.45, front + 0.17)
  blanket.rotation.y = 0.12
}

function lantern(group: THREE.Group, glow: Glow, x: number, front: number) {
  const z = front + 0.3
  part(group, cylinder(0.008, 0.008, 0.2, 4), paint(METAL, 0.5), x, 2.03, z)
  part(group, cylinder(0.02, 0.1, 0.07, 4), paint(METAL, 0.5), x, 1.96, z).rotation.y = Math.PI / 4
  part(group, rounded(0.13, 0.17, 0.13, 0.03), glow.lantern, x, 1.84, z, false)
  part(group, rounded(0.15, 0.025, 0.15, 0.008), paint(METAL, 0.5), x, 1.75, z)
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    part(group, rounded(0.018, 0.18, 0.018, 0.006), paint(METAL, 0.5), x + dx * 0.068, 1.84, z + dz * 0.068)
}

// A timber porch along the front: a plank floor, two posts with braces holding a lean-to roof, a bench under the
// left window and a lantern hung where the wall lamp was.
function porch(group: THREE.Group, { w, top, front, door: x0 }: Frame, glow: Glow) {
  const span = w - 0.5
  const deep = 0.44
  for (let k = 0; k < 4; k++)
    part(group, rounded(span, 0.05, deep / 4 - 0.014, 0.01), paint(PLANK, 0.8), 0, 0.025, front + (k + 0.5) * (deep / 4))
  const z = front + deep - 0.06
  const beam = 2.02
  for (const side of [-1, 1]) {
    const x = side * (span / 2 - 0.06)
    part(group, rounded(0.11, beam, 0.11, 0.02), paint(DARK_WOOD), x, beam / 2, z)
    part(group, rounded(0.05, 0.42, 0.05, 0.01), paint(DARK_WOOD), x - side * 0.14, beam - 0.18, z).rotation.z = side * 0.8
  }
  part(group, rounded(span + 0.12, 0.12, 0.12, 0.02), paint(DARK_WOOD), 0, beam, z)
  const reach = deep + 0.22
  const drop = top - 0.1 - (beam + 0.08)
  const slab = part(group, rounded(span + 0.36, 0.07, Math.hypot(reach, drop) + 0.06, 0.02), paint(TILE, 0.7), 0, beam + 0.08 + drop / 2, front + reach / 2)
  slab.rotation.x = Math.atan2(drop, reach)
  bench(group, x0 - 1.45, front)
  lantern(group, glow, x0 + LAMP_AT.x, front)
}

function log(group: THREE.Group, x: number, y: number, front: number, k: number) {
  const bark = tinted('log', k % 2 ? 0x6b4a2f : 0x7d5a3a, () => new THREE.CylinderGeometry(0.055, 0.055, 0.3, 9).rotateX(Math.PI / 2))
  part(group, bark, TINT, x, y, front + 0.17)
  const end = tinted('log-end', 0xd8b98c, () => new THREE.CylinderGeometry(0.046, 0.046, 0.01, 9).rotateX(Math.PI / 2))
  part(group, end, TINT, x, y, front + 0.32, false)
}

// A stone chimney through the roof with a cap and a clay pot, and a stack of firewood by the front wall.
function chimney(group: THREE.Group, frame: Frame) {
  const { top, front, door: x0 } = frame
  const { x, z } = CHIMNEY
  const height = CHIMNEY.top - top
  part(group, board(0.6, height, 0.5, 0.03, 0x8f897f), TINT, x, top + height / 2, z)
  const from = roofAt(frame, z + 0.25) - 0.25
  for (let row = 0; from + row * 0.16 < CHIMNEY.top - 0.08; row++) {
    const y = from + row * 0.16 + 0.08
    const shift = row % 2 ? 0.09 : 0
    for (let k = 0; k < 3; k++) {
      const wide = 0.19 + jitter(row * 3 + k, 0.05)
      part(group, stone(wide, 0.14, STONES[(row + k) % 4]), TINT, x - 0.2 + k * 0.2 + shift - 0.045, y, z + 0.27, false)
    }
    for (const side of [-1, 1])
      for (let k = 0; k < 2; k++) {
        const face = part(group, stone(0.22, 0.14, STONES[(row + k + 2) % 4]), TINT, x + side * 0.315, y, z - 0.11 + k * 0.23 - shift / 2, false)
        face.rotation.y = Math.PI / 2
      }
  }
  part(group, board(0.76, 0.08, 0.66, 0.02, 0x77716a), TINT, x, CHIMNEY.top + 0.04, z)
  part(group, drum(0.075, 0.095, 0.22, 0xa8573c), TINT, x, CHIMNEY.top + 0.19, z)
  part(group, drum(0.09, 0.09, 0.04, 0xa8573c), TINT, x, CHIMNEY.top + 0.3, z)
  const rows = [[-0.12, 0, 0.12, 0.24], [-0.06, 0.06, 0.18], [0, 0.12]]
  rows.forEach((row, level) => row.forEach((dx, k) => log(group, x0 + 1.9 + dx, 0.06 + level * 0.1, front, level * 4 + k)))
}

// A dormer in the front of the roof with a round window, the loft room under it lit at night.
function loft(group: THREE.Group, frame: Frame, glow: Glow) {
  const { top, door: x0 } = frame
  const face = 1.15
  const eave = 3.32
  const width = 1.3
  part(group, rounded(width, eave - top, face, 0.03), paint(PLASTER), x0, (eave + top) / 2, face / 2)
  for (const side of [-1, 1])
    part(group, rounded(0.07, eave - roofAt(frame, face) + 0.1, 0.07, 0.015), paint(DARK_WOOD), x0 + side * (width / 2 - 0.02), (eave + roofAt(frame, face)) / 2 - 0.05, face + 0.01)
  const gable = new THREE.Group()
  const length = face - 0.1
  gable.position.set(x0, eave, face - length / 2)
  gable.rotation.y = Math.PI / 2
  roof(gable, length, width, 0.36, TILE, PLASTER, 0)
  group.add(gable)
  const y = 3.03
  part(group, geo('loft-ring', () => new THREE.TorusGeometry(0.22, 0.035, 8, 28)), paint(DARK_WOOD), x0, y, face + 0.03)
  part(group, cylinder(0.2, 0.2, 0.04, 24), glow.window, x0, y, face + 0.02, false).rotation.x = Math.PI / 2
  part(group, rounded(0.03, 0.4, 0.03, 0.01), paint(DARK_WOOD), x0, y, face + 0.04, false)
  part(group, rounded(0.4, 0.03, 0.03, 0.01), paint(DARK_WOOD), x0, y, face + 0.04, false)
  part(group, rounded(0.5, 0.04, 0.09, 0.015), paint(0xe9dcc4), x0, y - 0.27, face + 0.05)
}

const UPGRADES: ((group: THREE.Group, frame: Frame, glow: Glow, season: Season) => void)[] = [windowBoxes, porch, chimney, loft]

export function cottage(building: PlannedBuilding, glow: Glow, { level, season }: HomeLook) {
  const group = new THREE.Group()
  const frame = frameOf(building)
  base(group, frame, glow, level)
  UPGRADES.slice(0, level).forEach((add) => add(group, frame, glow, season))
  return merged(group)
}

// One upgrade alone, for the moment it is built; the cottage is drawn whole with it once it has settled.
export function upgradeModel(building: PlannedBuilding, glow: Glow, { level, season }: HomeLook) {
  const group = new THREE.Group()
  UPGRADES[level - 1](group, frameOf(building), glow, season)
  return merged(group)
}

export const chimneyTop = (building: PlannedBuilding) => new THREE.Vector3(CHIMNEY.x, CHIMNEY.top + 0.34, CHIMNEY.z).add(new THREE.Vector3(building.x, 0, building.z))

// Where the cat naps on the porch once there is one, at the right of the door.
export const porchNook = (building: PlannedBuilding) => ({ x: building.x + building.door + 1.25, y: 0, z: building.z + frameOf(building).front + 0.24 })
