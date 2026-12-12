import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { at, Builder, leaf, sphereGeo, tube, v3 } from '../world/plants/kit'
import type { Season } from '../world/season'
import { buildingAsset, LAMP } from './buildingModels'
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
import { shadowChild } from './slim'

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
const SHINGLE = 0x8d6b4a
const SHINGLE_DARK = 0x6e5136
const STONES = [0xa39d92, 0x8f8a80, 0xb7b1a5, 0x827d74]
const LAMP_AT = { x: 0.62, y: 2.05 }
const CHIMNEY = { x: 1.6, z: 0.15, top: 4.25 }

export const BOXES: Record<Season, { leaves: number[]; blooms: number[] }> = {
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
  const b = new Builder()
  for (let k = 0; k < 9; k++) {
    const fx = -0.4 + k * 0.1 + jitter(k, 0.03)
    const fz = k % 2 ? 0.035 : -0.03
    const h = 0.1 + ((k * 37) % 5) * 0.016
    b.add(tube([v3(fx, 0, fz), v3(fx * 1.04, h * 0.6, fz), v3(fx * 1.06, h, fz)], 0.007, 0.005, 4), at(v3()), 'matte', 0x4f8a3a)
    for (const side of [-1, 1])
      b.add(leaf({ color: leaves[k % 2], profile: 'ovate', aspect: 0.6, fold: 0.25 }), at(v3(fx, 0.015, fz), 0.11, k * 1.3 + side * 1.4, -0.95, 0), 'matte')
    const color = blooms[k % blooms.length]
    const petals = blooms.length < 3 ? 3 : 5
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2 + k
      b.add(sphereGeo(8), at(v3(fx * 1.06 + Math.cos(a) * 0.02, h + 0.012, fz + Math.sin(a) * 0.02), v3(0.021, 0.013, 0.021)), 'matte', color)
    }
    b.add(sphereGeo(6), at(v3(fx * 1.06, h + 0.02, fz), 0.009), 'matte', 0xf2d36b)
  }
  for (let k = 0; k < 6; k++)
    b.add(leaf({ color: leaves[1], profile: 'ovate', aspect: 0.55, curl: 0.2 }), at(v3(-0.42 + k * 0.165, 0.005, 0.11), 0.1, k * 0.9, 2.3, 0), 'matte')
  for (const [, geometry] of b.geometries()) part(group, geometry, TINT, x, y + 0.1, front + 0.14, false)
}

// Painted board shutters either side of both front windows and a box of the season's flowers under each.
function windowBoxes(group: THREE.Group, { front, door: x0 }: Frame, _glow: Glow, season: Season) {
  for (const side of [-1, 1]) {
    const x = x0 + side * 1.45
    for (const out of [-0.6, 0.6]) shutter(group, x + out, front)
    flowerBox(group, x, front, BOXES[season])
  }
}

// A slatted garden bench with arms, a cushion leaning on its back and a blanket folded over one arm.
function bench(group: THREE.Group, x: number, front: number) {
  for (const dz of [0.11, 0.2]) part(group, rounded(0.86, 0.04, 0.08, 0.012), paint(PLANK, 0.8), x, 0.38, front + dz)
  part(group, rounded(0.86, 0.05, 0.04, 0.012), paint(PLANK, 0.8), x, 0.7, front + 0.06)
  for (let k = 0; k < 5; k++) part(group, rounded(0.05, 0.26, 0.025, 0.008), paint(PLANK, 0.8), x - 0.3 + k * 0.15, 0.55, front + 0.065)
  for (const side of [-1, 1]) {
    const dx = side * 0.43
    part(group, rounded(0.05, 0.36, 0.05, 0.01), paint(DARK_WOOD), dx + x, 0.18, front + 0.23)
    part(group, rounded(0.05, 0.72, 0.05, 0.01), paint(DARK_WOOD), dx + x, 0.36, front + 0.06)
    part(group, rounded(0.06, 0.04, 0.24, 0.012), paint(DARK_WOOD), dx + x, 0.52, front + 0.15)
  }
  const cushion = part(group, tinted('cushion', 0xc77a5a, () => new RoundedBoxGeometry(0.26, 0.22, 0.08, 3, 0.035)), TINT, x - 0.2, 0.52, front + 0.12)
  cushion.rotation.set(-0.25, 0.15, 0)
  part(group, tinted('blanket', 0xe8dcc0, () => new RoundedBoxGeometry(0.1, 0.12, 0.26, 2, 0.03)), TINT, x + 0.43, 0.5, front + 0.15)
}

// Hung from the porch beam on a short chain.
function lantern(group: THREE.Group, glow: Glow, x: number, z: number) {
  part(group, cylinder(0.008, 0.008, 0.12, 4), paint(METAL, 0.5), x, 1.9, z)
  part(group, cylinder(0.02, 0.12, 0.08, 4), paint(METAL, 0.5), x, 1.82, z).rotation.y = Math.PI / 4
  part(group, rounded(0.15, 0.2, 0.15, 0.035), glow.lantern, x, 1.68, z, false)
  part(group, rounded(0.17, 0.03, 0.17, 0.01), paint(METAL, 0.5), x, 1.565, z)
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    part(group, rounded(0.02, 0.21, 0.02, 0.006), paint(METAL, 0.5), x + dx * 0.078, 1.68, z + dz * 0.078)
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
  const reach = deep + 0.14
  const drop = top - 0.1 - (beam + 0.08)
  const length = Math.hypot(reach, drop) + 0.06
  const slab = part(group, board(span + 0.36, 0.07, length, 0.02, SHINGLE), TINT, 0, beam + 0.08 + drop / 2, front + reach / 2)
  slab.rotation.x = Math.atan2(drop, reach)
  for (const k of [-1, 0, 1]) part(slab, board(span + 0.36, 0.02, 0.035, 0.008, SHINGLE_DARK), TINT, 0, 0.04, k * length * 0.3)
  bench(group, x0 - 1.45, front)
  lantern(group, glow, x0 + LAMP_AT.x, z)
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

// The upgrades as the authored model names them, each a node over its parts, which are named `<upgrade>_<part>`.
export const UPGRADE_NODES = ['WindowBoxes', 'Porch', 'Chimney', 'Loft']
const FLOWERS = /^WindowBoxes_(Leaves|Blooms)(\d)$/

// A window box's greens or blooms in one of the season's colours, over the shading the model gives them.
function inFlower(geometry: THREE.BufferGeometry, color: number) {
  const tinted = geometry.clone()
  const { r, g, b } = new THREE.Color(color)
  const colors = tinted.getAttribute('color')
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, colors.getX(i) * r, colors.getY(i) * g, colors.getZ(i) * b)
  return tinted
}

// The authored cottage's parts under the nodes named in `layers` ('' for the cottage itself), merged into one painted
// body casting one shadow and one mesh for each glow, or undefined while its model is not loaded. From the chimney on,
// the windows glow with the hearth.
function authored(glow: Glow, layers: string[], level: number, season: Season) {
  const asset = buildingAsset('cottage')
  if (!asset) return undefined
  const roles = new Map<string, THREE.BufferGeometry[]>()
  const add = (role: string, geometry: THREE.BufferGeometry) => roles.set(role, [...(roles.get(role) ?? []), geometry])
  for (const [name, geometry] of asset.parts) {
    const [layer, role] = name.includes('_') ? name.split('_') : ['', name]
    if (!layers.includes(layer)) continue
    const flower = FLOWERS.exec(name)
    if (!flower) add(role, geometry)
    else {
      const colors = BOXES[season][flower[1] === 'Leaves' ? 'leaves' : 'blooms']
      add('Body', inFlower(geometry, colors[Number(flower[2]) % colors.length]))
    }
  }
  const join = (role: string) => mergeGeometries(roles.get(role) ?? [])
  const group = new THREE.Group()
  const body = new THREE.Mesh(join('Body'), TINT)
  shadowChild(body, join('Shadow'))
  const lit = { Window: level >= 3 ? glow.hearth : glow.window, Lamp: glow.lamp, Lantern: glow.lantern }
  group.add(body, ...Object.entries(lit).flatMap(([role, material]) => (roles.has(role) ? [new THREE.Mesh(join(role), material)] : [])))
  for (const mesh of group.children) mesh.receiveShadow = true
  if (asset.light && layers.includes('')) glow.light(group, asset.light.x, asset.light.y, asset.light.z, LAMP.peak, LAMP.reach)
  return group
}

// The cottage built here in code, which stands only when its authored model could not be had.
export function builtCottage(building: PlannedBuilding, glow: Glow, { level, season }: HomeLook) {
  const group = new THREE.Group()
  const frame = frameOf(building)
  base(group, frame, glow, level)
  UPGRADES.slice(0, level).forEach((add) => add(group, frame, glow, season))
  return merged(group)
}

export const cottage = (building: PlannedBuilding, glow: Glow, look: HomeLook) =>
  authored(glow, ['', ...UPGRADE_NODES.slice(0, look.level)], look.level, look.season) ?? builtCottage(building, glow, look)

// One upgrade alone, for the moment it is built; the cottage is drawn whole with it once it has settled.
export function upgradeModel(building: PlannedBuilding, glow: Glow, { level, season }: HomeLook) {
  const model = authored(glow, [UPGRADE_NODES[level - 1]], level, season)
  if (model) return model
  const group = new THREE.Group()
  UPGRADES[level - 1](group, frameOf(building), glow, season)
  return merged(group)
}

export const chimneyTop = (building: PlannedBuilding) => new THREE.Vector3(CHIMNEY.x, CHIMNEY.top + 0.3, CHIMNEY.z).add(new THREE.Vector3(building.x, 0, building.z))

// Where the cat naps on the porch once there is one, at the right of the door.
export const porchNook = (building: PlannedBuilding) => ({ x: building.x + building.door + 1.25, y: 0, z: building.z + frameOf(building).front + 0.24 })
