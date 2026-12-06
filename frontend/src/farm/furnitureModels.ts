import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { cylinder, geo, lathe, paint, part, rounded } from './farmModels'
import {
  type Baked,
  bake,
  bar,
  blob,
  DIAL,
  ember,
  GLASS,
  LEAVES,
  lightPool,
  lilyPad,
  MOVE,
  moss,
  moving,
  rng,
  WATER,
  wedge,
} from './livingModels'
import { flame, lumpy, stripes, tube, v } from './seasonalModels'

export const FURNITURE = [
  'mailbox',
  'garden_chair',
  'garden_table',
  'picnic_blanket',
  'raised_bed',
  'watering_can_stand',
  'adirondack_chair',
  'large_planter',
  'bird_feeder',
  'garden_barrow',
  'bistro_set',
  'trough_planter',
  'lantern_trio',
  'parasol',
  'fire_pit',
  'potting_bench',
  'bird_table',
  'string_lights',
  'sundial_planter',
  'porch_swing',
  'heron_statue',
  'hammock_stand',
  'armillary',
  'pergola',
  'fountain',
  'gazebo',
] as const
export type FurnitureKey = (typeof FURNITURE)[number]
export const isFurniture = (key: string): key is FurnitureKey => FURNITURE.some((piece) => piece === key)

// The pick box over each piece wider than a tile, in tiles across and deep.
export const FURNITURE_FOOTPRINTS: Partial<Record<FurnitureKey, [number, number]>> = {
  picnic_blanket: [1.6, 0.95],
  raised_bed: [1.85, 0.85],
  bistro_set: [1.8, 0.7],
  trough_planter: [1.8, 0.5],
  potting_bench: [1.7, 0.6],
  string_lights: [1.9, 0.4],
  porch_swing: [1.9, 0.9],
  hammock_stand: [1.95, 0.8],
  pergola: [1.9, 1.9],
  fountain: [1.9, 1.9],
  gazebo: [2.9, 2.9],
}

const TEAK = 0xa8784c
const HONEY = 0xb88a5a
const WEATHERED = 0x9b7a58
const IRON = 0x2e3236
const STONE = 0xa39a88
const SAGE = 0x86a08a
const DEEP_SAGE = 0x5f7a68
const CREAM = 0xefe6d2
const OATMEAL = 0xdccfb4
const CLAY = 0xbf6f48
const SOIL = 0x4a3426
const ZINC = 0xa9b1b5
const BRONZE = 0x8a6a42
const ROSE = 0xc98b6b
const LAVENDER = [0x8a72b8, 0x9a86c6, 0x7d68ad]
const GREYS = [0x9a9386, 0xaaa294, 0x878074, 0xb2ab9c, 0x908a7c]

const Y = new THREE.Vector3(0, 1, 0)
const leaf = () => geo('furn-leaf', () => new THREE.SphereGeometry(1, 5, 3))
const floret = () => geo('furn-floret', () => new THREE.SphereGeometry(0.013, 5, 3))
const nub = (r: number) => geo(`furn-nub-${r}`, () => new THREE.SphereGeometry(r, 6, 4))
const bush = () =>
  geo('furn-bush', () => {
    const sphere = new THREE.SphereGeometry(1, 10, 7)
    const position = sphere.getAttribute('position')
    const at = new THREE.Vector3()
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).multiplyScalar(1 + 0.1 * Math.sin(at.x * 6 + at.y * 4) * Math.cos(at.z * 5 - at.y * 3))
      position.setXYZ(i, at.x, at.y, at.z)
    }
    sphere.computeVertexNormals()
    return sphere
  })
const vineLeaf = () => geo('furn-vine-leaf', () => new THREE.SphereGeometry(1, 5, 4).scale(0.05, 0.011, 0.07).translate(0, 0, 0.055))

// A box with its edges planed off, a tenth of the triangles of a fully rounded one; most furniture is made of these.
const plank = (w: number, h: number, d: number, r = 0.01) =>
  geo(`furn-plank-${w}-${h}-${d}-${r}`, () => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2, h / 2, d / 2)))

// A flat board from one point to another, `w` across and `t` thick.
function board(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, w: number, t: number, material: THREE.Material) {
  const along = to.clone().sub(from)
  const mesh = part(parent, plank(w, along.length(), t, Math.min(w, t) / 3), material)
  mesh.position.copy(from).addScaledVector(along, 0.5)
  mesh.quaternion.setFromUnitVectors(Y, along.normalize())
  return mesh
}

const rail = (parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, size: number, material: THREE.Material) =>
  board(parent, from, to, size, size, material)

function rod(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, r: number, material: THREE.Material, segments = 8) {
  const along = to.clone().sub(from)
  const mesh = part(parent, cylinder(r, r, along.length(), segments), material, 0, 0, 0, r > 0.012)
  mesh.position.copy(from).addScaledVector(along, 0.5)
  mesh.quaternion.setFromUnitVectors(Y, along.normalize())
  return mesh
}

const ring = (r: number, tube: number, arc = Math.PI * 2) =>
  geo(`furn-ring-${r}-${tube}-${arc}`, () => new THREE.TorusGeometry(r, tube, 6, Math.max(12, Math.round(r * 120)), arc).rotateX(Math.PI / 2))

function clayPot(parent: THREE.Object3D, x: number, y: number, z: number, r: number, color = CLAY) {
  const shape: [number, number][] = [[0.001, 0], [0.72, 0], [0.86, 0.72], [0.98, 0.76], [1, 0.92], [0.9, 0.94], [0.84, 0.8], [0.001, 0.8]]
  const pot = part(parent, lathe('furn-pot', shape, 14), paint(color, 0.9), x, y, z)
  pot.scale.setScalar(r)
  part(parent, cylinder(0.85 * r, 0.85 * r, 0.01, 16), paint(SOIL, 1), x, y + 0.79 * r, z, false)
  return y + 0.8 * r
}

function mound(parent: THREE.Object3D, x: number, y: number, z: number, r: number, color: number, squash = 0.7) {
  const mesh = part(parent, bush(), paint(color, 0.85), x, y, z)
  mesh.scale.set(r, r * squash, r)
  return mesh
}

// Tiny flowers dotted over a mound.
function dots(parent: THREE.Object3D, x: number, y: number, z: number, r: number, count: number, colors: number[], random: () => number) {
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2
    const up = 0.25 + random() * 0.75
    const out = Math.sqrt(1 - up * up)
    const flower = part(parent, floret(), paint(colors[i % colors.length], 0.6), x + Math.cos(a) * out * r, y + up * r * 0.7, z + Math.sin(a) * out * r, false)
    moving(flower, MOVE.flutter)
  }
}

// A box `w` wide, bowed back by `bend` at its middle, like a chair's curved back slat.
const bent = (w: number, h: number, t: number, bend: number) =>
  geo(`furn-bent-${w}-${h}-${t}-${bend}`, () => {
    const box = new THREE.BoxGeometry(w, h, t, 10, 1, 1)
    const position = box.getAttribute('position')
    for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) - bend * (1 - ((2 * position.getX(i)) / w) ** 2))
    box.computeVertexNormals()
    return box
  })

// A slatted wooden garden chair facing +z, with a seat cushion.
function chair(parent: THREE.Object3D) {
  const wood = paint(TEAK, 0.8)
  const apron = paint(0x94673f, 0.8)
  const back = (y: number) => -0.2 - 0.075 * y
  for (const side of [-1, 1]) {
    const x = side * 0.2
    rail(parent, v(x, 0, 0.19), v(x, 0.43, 0.19), 0.042, wood)
    rail(parent, v(x, 0, back(0)), v(x, 0.96, back(0.96)), 0.042, wood)
    rail(parent, v(x, 0.4, 0.21), v(x, 0.4, -0.23), 0.036, apron)
    rail(parent, v(x, 0.13, 0.19), v(x, 0.13, back(0.13)), 0.024, apron)
  }
  rail(parent, v(-0.2, 0.13, 0), v(0.2, 0.13, 0), 0.022, apron)
  for (let k = 0; k < 5; k++) part(parent, plank(0.46, 0.024, 0.074, 0.01), wood, 0, 0.432, 0.168 - k * 0.086)
  for (const [y, h] of [[0.9, 0.085], [0.6, 0.045]]) part(parent, plank(0.44, h, 0.026, 0.012), wood, 0, y, back(y)).rotation.x = -0.075
  for (const x of [-0.1, 0, 0.1]) part(parent, plank(0.055, 0.26, 0.018, 0.008), wood, x, 0.75, back(0.75)).rotation.x = -0.075
  part(parent, rounded(0.4, 0.04, 0.38, 0.018), paint(OATMEAL, 0.95), 0, 0.465, -0.005)
  for (const x of [-0.17, 0.17]) part(parent, bar(0.012, 0.05, 0.012), paint(0xc4b494, 0.95), x, 0.46, -0.21, false)
}

function gardenChair() {
  const group = new THREE.Group()
  chair(group)
  return bake(group)
}

function gardenTable() {
  const group = new THREE.Group()
  const wood = paint(TEAK, 0.8)
  const random = rng(41)
  part(group, lathe('table-top', [[0.001, 0.635], [0.4, 0.635], [0.418, 0.648], [0.412, 0.666], [0.395, 0.672], [0.001, 0.672]], 48), wood)
  for (let k = 1; k < 7; k++) {
    const x = (k - 3.5) * 0.113
    part(group, bar(0.006, 0.003, 2 * Math.sqrt(0.398 ** 2 - x * x)), paint(0x7a5232, 0.9), x, 0.6715, 0, false)
  }
  const corners = [v(-0.2, 0.615, -0.2), v(0.2, 0.615, -0.2), v(0.2, 0.615, 0.2), v(-0.2, 0.615, 0.2)]
  corners.forEach((corner, k) => {
    rail(group, corner.clone().setY(0.64), v(corner.x * 1.2, 0, corner.z * 1.2), 0.045, wood)
    rail(group, corner, corners[(k + 1) % 4], 0.03, wood)
  })
  rail(group, v(-0.225, 0.2, -0.225), v(0.225, 0.2, 0.225), 0.03, wood)
  rail(group, v(-0.225, 0.21, 0.225), v(0.225, 0.21, -0.225), 0.03, wood)
  const top = clayPot(group, 0.04, 0.672, -0.02, 0.085)
  mound(group, 0.04, top + 0.03, -0.02, 0.085, 0x5f7f45)
  dots(group, 0.04, top + 0.03, -0.02, 0.085, 14, [0xd8c8ec, 0xf4f0f6], random)
  const cup: [number, number][] = [[0.001, 0], [0.03, 0], [0.036, 0.06], [0.032, 0.06], [0.026, 0.008], [0.001, 0.008]]
  part(group, lathe('furn-mug', cup, 14), paint(CREAM, 0.4), -0.2, 0.67, 0.14)
  part(group, ring(0.017, 0.004, Math.PI), paint(CREAM, 0.4), -0.235, 0.7, 0.14).rotation.set(0, 0, Math.PI / 2)
  return bake(group)
}

function bistroChair(parent: THREE.Object3D, x: number, turn: number) {
  const group = new THREE.Group()
  group.position.x = x
  group.rotation.y = turn
  parent.add(group)
  const metal = paint(DEEP_SAGE, 0.45)
  for (const side of [-1, 1]) {
    tube(group, `bistro-back-${side}`, [v(side * 0.15, 0, -0.17), v(side * 0.15, 0.42, -0.14), v(side * 0.145, 0.62, -0.17), v(side * 0.14, 0.82, -0.21)], 0.011, metal)
    tube(group, `bistro-front-${side}`, [v(side * 0.17, 0, 0.17), v(side * 0.155, 0.2, 0.15), v(side * 0.15, 0.42, 0.14)], 0.011, metal)
  }
  part(group, ring(0.15, 0.007), metal, 0, 0.15, 0)
  for (let k = 0; k < 5; k++) part(group, plank(0.34, 0.016, 0.055, 0.007), metal, 0, 0.43, 0.13 - k * 0.064)
  for (const y of [0.79, 0.69, 0.59]) part(group, bent(0.29, 0.045, 0.012, 0.03), metal, 0, y, -0.14 - (y - 0.42) * 0.175).rotation.x = -0.17
}

function bistroSet() {
  const group = new THREE.Group()
  const metal = paint(DEEP_SAGE, 0.45)
  part(group, cylinder(0.3, 0.3, 0.022, 36), metal, 0, 0.64, 0)
  part(group, ring(0.3, 0.012), metal, 0, 0.645, 0)
  const stem: [number, number][] = [[0.001, 0.06], [0.03, 0.06], [0.022, 0.2], [0.018, 0.5], [0.03, 0.6], [0.05, 0.63], [0.001, 0.63]]
  part(group, lathe('bistro-stem', stem, 14), metal)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2
    const at = (r: number, y: number) => v(Math.cos(a) * r, y, Math.sin(a) * r)
    tube(group, `bistro-foot-${k}`, [at(0.01, 0.12), at(0.12, 0.07), at(0.22, 0.02), at(0.25, 0.01)], 0.012, metal)
  }
  bistroChair(group, -0.6, Math.PI / 2)
  bistroChair(group, 0.6, -Math.PI / 2)
  const cream = paint(CREAM, 0.35)
  for (const [x, z] of [[-0.14, 0.06], [0.15, -0.05]]) {
    part(group, cylinder(0.055, 0.045, 0.008, 20), cream, x, 0.656, z)
    part(group, lathe('furn-mug', [[0.001, 0], [0.03, 0], [0.036, 0.06], [0.032, 0.06], [0.026, 0.008], [0.001, 0.008]], 14), cream, x, 0.66, z)
    part(group, cylinder(0.03, 0.03, 0.004, 14), paint(0x6b4a2f, 0.3), x, 0.712, z, false)
  }
  const jar: [number, number][] = [[0.001, 0], [0.04, 0], [0.045, 0.06], [0.03, 0.12], [0.022, 0.13], [0.026, 0.145], [0.001, 0.145]]
  part(group, lathe('bistro-jar', jar, 16), paint(0xbfd3cf, 0.15), 0, 0.651, 0.14)
  const random = rng(9)
  for (let k = 0; k < 5; k++) {
    const stalk = part(group, cylinder(0.003, 0.003, 0.16, 4), paint(0x5b7a3a, 0.8), (random() - 0.5) * 0.03, 0.85, 0.14 + (random() - 0.5) * 0.03, false)
    stalk.rotation.set(random() * 0.4 - 0.2, 0, random() * 0.4 - 0.2)
    part(group, nub(0.016), paint([0xf6f1e4, 0xf2d26a][k % 2], 0.6), stalk.position.x * 3, 0.93, 0.14 + (stalk.position.z - 0.14) * 3, false)
  }
  return bake(group)
}

// One panel of a parasol's canopy, from the apex to the rim between two ribs, sagging a little between them.
function canopyPanel(a0: number, a1: number, r: number, rise: number) {
  return geo(`parasol-panel-${a0.toFixed(3)}`, () => {
    const rows = 6
    const positions: number[] = []
    const at = (u: number, s: number) => {
      const a = a0 + (a1 - a0) * s
      const reach = r * u * (1 - 0.06 * Math.sin(Math.PI * s))
      return [Math.sin(a) * reach, rise * (1 - u) + 0.06 * Math.sin(Math.PI * u) - 0.035 * u * Math.sin(Math.PI * s), Math.cos(a) * reach]
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < rows; j++) {
        const [u0, u1, s0, s1] = [i / rows, (i + 1) / rows, j / rows, (j + 1) / rows]
        const quad = [at(u0, s0), at(u1, s0), at(u1, s1), at(u0, s1)]
        positions.push(...quad[0], ...quad[2], ...quad[1], ...quad[0], ...quad[3], ...quad[2])
        positions.push(...quad[0], ...quad[1], ...quad[2], ...quad[0], ...quad[2], ...quad[3])
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.computeVertexNormals()
    return geometry
  })
}

function parasol() {
  const group = new THREE.Group()
  const wood = paint(HONEY, 0.7)
  const canvas = paint(0xece3cd, 0.95)
  const trim = paint(SAGE, 0.9)
  const iron = paint(IRON, 0.5)
  const base: [number, number][] = [[0.001, 0], [0.24, 0], [0.25, 0.03], [0.2, 0.06], [0.08, 0.09], [0.05, 0.13], [0.001, 0.13]]
  part(group, lathe('parasol-base', base, 24), iron)
  part(group, cylinder(0.022, 0.024, 2.08, 12), wood, 0, 1.12, 0)
  const ribs = 8
  const rim = 1.0
  const top = 2.12
  const drop = 0.34
  for (let k = 0; k < ribs; k++) {
    const a0 = (k / ribs) * Math.PI * 2
    const a1 = ((k + 1) / ribs) * Math.PI * 2
    part(group, canopyPanel(a0, a1, rim, drop), canvas, 0, top - drop, 0)
    const end = v(Math.sin(a0) * rim, top - drop - 0.005, Math.cos(a0) * rim)
    rod(group, v(0, top - 0.03, 0), end, 0.007, wood, 5)
    rod(group, v(0, 1.6, 0), v(Math.sin(a0) * 0.45, top - drop * 0.45 - 0.02, Math.cos(a0) * 0.45), 0.006, wood, 5)
    const middle = (a0 + a1) / 2
    const flap = part(group, plank(0.72, 0.09, 0.008, 0.004), trim, Math.sin(middle) * rim * 0.95, top - drop - 0.05, Math.cos(middle) * rim * 0.95)
    flap.rotation.y = middle
    part(group, nub(0.014), wood, end.x, end.y - 0.01, end.z, false)
  }
  part(group, cylinder(0.04, 0.04, 0.06, 12), wood, 0, 1.6, 0)
  part(group, lathe('parasol-finial', [[0.001, 0], [0.04, 0], [0.045, 0.03], [0.02, 0.07], [0.03, 0.1], [0.001, 0.13]], 12), wood, 0, top - 0.01, 0)
  part(group, cylinder(0.006, 0.006, 0.09, 6), iron, 0.03, 1.25, 0).rotation.z = Math.PI / 2
  part(group, nub(0.016), wood, 0.08, 1.25, 0, false)
  return bake(group)
}

function adirondackChair() {
  const group = new THREE.Group()
  group.position.z = 0.05
  const paintwork = paint(0x8aa38c, 0.72)
  const shade = paint(0x7c957f, 0.72)
  for (const side of [-1, 1]) {
    board(group, v(side * 0.27, 0.36, 0.36), v(side * 0.27, 0.03, -0.42), 0.032, 0.1, shade)
    part(group, plank(0.034, 0.6, 0.085, 0.012), paintwork, side * 0.29, 0.3, 0.27)
    const arm = part(group, plank(0.15, 0.025, 0.8, 0.012), paintwork, side * 0.34, 0.615, -0.0)
    arm.rotation.x = 0.04
    part(group, plank(0.03, 0.09, 0.1, 0.01), shade, side * 0.29, 0.56, 0.31)
    board(group, v(side * 0.27, 0.06, -0.38), v(side * 0.3, 0.6, -0.33), 0.03, 0.07, shade)
  }
  const seat = (z: number) => 0.4 - (0.36 - z) * 0.45
  for (let k = 0; k < 6; k++) {
    const z = 0.33 - k * 0.085
    part(group, plank(0.58, 0.022, 0.07, 0.01), paintwork, 0, seat(z), z).rotation.x = -0.42
  }
  const lean = 0.36
  for (let k = 0; k < 7; k++) {
    const x = (k - 3) * 0.084
    const length = 0.7 + 0.16 * (1 - (x / 0.3) ** 2)
    const foot = v(x * 0.82, 0.2, -0.2)
    const head = v(x * 1.18, 0.2 + Math.cos(lean) * length, -0.2 - Math.sin(lean) * length)
    board(group, foot, head, 0.074, 0.022, paintwork)
  }
  for (const [s, w] of [[0.22, 0.56], [0.62, 0.66]]) {
    const y = 0.2 + Math.cos(lean) * 0.75 * s
    part(group, plank(w, 0.06, 0.022, 0.01), shade, 0, y, -0.225 - Math.sin(lean) * 0.75 * s).rotation.x = -lean
  }
  const mug: [number, number][] = [[0.001, 0], [0.032, 0], [0.034, 0.075], [0.03, 0.075], [0.028, 0.006], [0.001, 0.006]]
  part(group, lathe('adirondack-mug', mug, 14), paint(CREAM, 0.35), 0.35, 0.63, 0.22)
  part(group, geo('adirondack-mug-rim', () => new THREE.TorusGeometry(0.033, 0.003, 4, 16).rotateX(Math.PI / 2)), paint(0x3f6b8a, 0.4), 0.35, 0.704, 0.22, false)
  part(group, ring(0.018, 0.004, Math.PI), paint(CREAM, 0.35), 0.385, 0.67, 0.22).rotation.set(0, 0, Math.PI / 2)
  return bake(group)
}

function porchSwing() {
  const group = new THREE.Group()
  const wood = paint(HONEY, 0.75)
  const frame = paint(0xa77a4c, 0.8)
  const rope = paint(0xd8c49a, 0.95)
  const top = 1.92
  for (const side of [-1, 1]) {
    const x = side * 0.93
    for (const z of [-0.42, 0.42]) {
      board(group, v(x, 0, z), v(x, top - 0.02, 0), 0.075, 0.075, frame)
      part(group, plank(0.13, 0.04, 0.13, 0.012), paint(STONE, 0.95), x, 0.02, z)
    }
    part(group, plank(0.06, 0.07, 0.62, 0.015), frame, x, 0.62, 0)
    part(group, plank(0.06, 0.18, 0.22, 0.015), frame, x, top - 0.16, 0)
  }
  part(group, plank(2.04, 0.1, 0.1, 0.02), frame, 0, top + 0.03, 0)
  const pivot = v(0, top, 0)
  const swinging = (mesh: THREE.Mesh) => moving(mesh, MOVE.rock, pivot, true)
  const seatY = 0.5
  const seat = new THREE.Group()
  group.add(seat)
  for (let k = 0; k < 5; k++) part(seat, plank(1.24, 0.024, 0.085, 0.01), wood, 0, seatY, 0.19 - k * 0.095)
  for (const side of [-1, 1]) {
    const x = side * 0.62
    part(seat, plank(0.05, 0.05, 0.5, 0.015), frame, x, seatY - 0.035, -0.0)
    board(seat, v(x, seatY - 0.02, -0.22), v(x, seatY + 0.48, -0.32), 0.05, 0.05, frame)
    part(seat, plank(0.07, 0.03, 0.46, 0.012), wood, x, seatY + 0.22, -0.01)
    part(seat, plank(0.04, 0.22, 0.04, 0.01), frame, x, seatY + 0.11, 0.19)
    for (const z of [0.18, -0.24]) {
      const from = v(side * 0.66, top - 0.02, 0)
      const to = v(x, z > 0 ? seatY + 0.24 : seatY + 0.44, z > 0 ? z : -0.3)
      rod(seat, from, to, 0.009, rope, 6)
    }
  }
  for (let k = 0; k < 9; k++) {
    const x = -0.52 + k * 0.13
    board(seat, v(x, seatY + 0.03, -0.22), v(x, seatY + 0.45, -0.31), 0.085, 0.02, wood)
  }
  part(seat, plank(1.22, 0.07, 0.022, 0.012), frame, 0, seatY + 0.43, -0.305).rotation.x = -0.21
  part(seat, rounded(1.16, 0.06, 0.42, 0.028), paint(OATMEAL, 0.95), 0, seatY + 0.045, 0)
  const pillows: [number, number, number][] = [[-0.38, 0.12, SAGE], [0.4, -0.1, ROSE]]
  for (const [x, turn, color] of pillows) {
    const pillow = part(seat, rounded(0.3, 0.28, 0.09, 0.05), paint(color, 0.95), x, seatY + 0.24, -0.17)
    pillow.rotation.set(-0.25, turn, turn * 0.5)
  }
  const throwing = part(seat, rounded(0.34, 0.05, 0.36, 0.02), paint(0xc9bda2, 0.95), 0.08, seatY + 0.1, 0.02)
  throwing.rotation.y = 0.15
  seat.traverse((child) => {
    if (child instanceof THREE.Mesh) swinging(child)
  })
  return bake(group)
}

function hammockStand() {
  const group = new THREE.Group()
  const wood = paint(0xb07c4f, 0.7)
  const rope = paint(0xd8c49a, 0.95)
  const arc = [v(-0.94, 1.14, 0), v(-0.87, 0.75, 0), v(-0.7, 0.32, 0), v(-0.4, 0.1, 0), v(0, 0.07, 0), v(0.4, 0.1, 0), v(0.7, 0.32, 0), v(0.87, 0.75, 0), v(0.94, 1.14, 0)]
  part(group, geo('hammock-arc', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 48, 0.045, 8)), wood, 0, 0, 0)
  for (const x of [-0.42, 0.42]) {
    part(group, plank(0.09, 0.07, 0.78, 0.02), wood, x, 0.035, 0)
    for (const z of [-0.37, 0.37]) part(group, plank(0.11, 0.02, 0.06, 0.008), paint(0x3a2a1e, 0.8), x, 0.01, z)
  }
  for (const side of [-1, 1]) {
    part(group, geo('hammock-hook', () => new THREE.TorusGeometry(0.035, 0.008, 6, 14)), paint(IRON, 0.5), side * 0.95, 1.17, 0)
  }
  const pivot = v(0, 1.1, 0)
  const swinging = (mesh: THREE.Mesh) => moving(mesh, MOVE.rock, pivot, true)
  for (const side of [-1, 1]) {
    swinging(part(group, plank(0.03, 0.03, 0.66, 0.01), wood, side * 0.66, 0.86, 0))
    for (const z of [-0.3, -0.15, 0, 0.15, 0.3]) swinging(rod(group, v(side * 0.93, 1.13, 0), v(side * 0.66, 0.87, z), 0.005, rope, 4))
  }
  const bed = new THREE.Group()
  bed.rotation.y = Math.PI / 2
  group.add(bed)
  const sag = new THREE.CatmullRomCurve3([v(0, 0.86, -0.66), v(0, 0.62, -0.36), v(0, 0.54, 0), v(0, 0.62, 0.36), v(0, 0.86, 0.66)])
  stripes(bed, 'hammock-stand', sag, 0.3, [0xefe6d2, 0xe6dbc3, 0xefe6d2, 0xe6dbc3, 0xefe6d2, 0xe6dbc3, 0xefe6d2, 0xe6dbc3, 0xefe6d2], 0.06)
  for (const side of [-1, 1]) {
    for (let k = 1; k < 14; k++) {
      const at = sag.getPointAt(k / 14)
      part(bed, bar(0.008, 0.08, 0.006), rope, side * 0.31, at.y + 0.02, at.z, false)
    }
  }
  const pillow = part(group, rounded(0.2, 0.08, 0.3, 0.04), paint(OATMEAL, 0.95), 0.44, 0.7, 0)
  pillow.rotation.z = -0.4
  const blanket = part(group, plank(0.42, 0.03, 0.5, 0.012), paint(SAGE, 0.95), -0.12, 0.6, 0.02)
  blanket.rotation.z = 0.08
  bed.traverse((child) => {
    if (child instanceof THREE.Mesh) swinging(child)
  })
  swinging(pillow)
  swinging(blanket)
  return bake(group)
}

function firePit() {
  const group = new THREE.Group()
  const random = rng(23)
  part(group, cylinder(0.3, 0.3, 0.02, 24), paint(0x3b3430, 1), 0, 0.01, 0, false)
  for (const [count, r, y, turn] of [[16, 0.37, 0.05, 0], [14, 0.35, 0.135, 0.2]]) {
    for (let k = 0; k < count; k++) {
      const a = ((k + turn) / count) * Math.PI * 2
      const stone = part(group, plank(0.15, 0.085, 0.12, 0.035), paint(GREYS[Math.floor(random() * GREYS.length)], 0.95), Math.cos(a) * r, y, Math.sin(a) * r)
      stone.rotation.set(random() * 0.12 - 0.06, -a + Math.PI / 2, random() * 0.1 - 0.05)
      stone.scale.set(0.9 + random() * 0.25, 0.9 + random() * 0.3, 1)
    }
  }
  const char = paint(0x3a2a1e, 0.95)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2
    rod(group, v(Math.cos(a) * 0.19, 0.03, Math.sin(a) * 0.19), v(Math.cos(a) * 0.015, 0.24, Math.sin(a) * 0.015), 0.018, char, 7)
  }
  for (let i = 0; i < 18; i++) {
    const a = random() * Math.PI * 2
    const r = random() * 0.22
    const coal = part(group, leaf(), ember(random() < 0.5 ? 0x6a1e10 : 0x8a2e14), Math.cos(a) * r, 0.04, Math.sin(a) * r, false)
    coal.scale.set(0.035, 0.022, 0.03)
  }
  const tongues: [number, number, number, number, number][] = [
    [0, 0, 1.6, 0xff8a2a, 0],
    [0.08, 0.04, 1.1, 0xff7a22, 0.3],
    [-0.08, -0.03, 1.2, 0xff9a32, -0.25],
    [0.03, -0.08, 1.0, 0xff7a22, 0.15],
    [-0.04, 0.08, 0.95, 0xff8a2a, -0.2],
    [0, 0, 0.9, 0xffd36a, 0],
    [0.03, 0.01, 0.6, 0xffe08a, 0.15],
  ]
  for (const [x, z, h, color, lean] of tongues) flame(group, x, 0.04, z, h, color, lean)
  for (const [x, y, z, turn] of [[0.26, 0.042, 0.34, 0.5], [0.31, 0.042, 0.25, 0.62], [0.285, 0.11, 0.295, 0.56]]) {
    const log = part(group, cylinder(0.038, 0.042, 0.32, 9), paint(0x6b4a32, 0.9), x, y, z)
    log.rotation.set(Math.PI / 2, 0, turn)
  }
  return bake(group, lightPool())
}

function fountain() {
  const group = new THREE.Group()
  const stone = paint(0xb0a896, 0.95)
  const basin: [number, number][] = [
    [0.001, 0], [0.93, 0], [0.95, 0.03], [0.91, 0.08], [0.9, 0.3], [0.95, 0.34], [0.95, 0.4], [0.91, 0.43], [0.82, 0.43], [0.79, 0.4],
    [0.78, 0.12], [0.001, 0.12],
  ]
  part(group, lathe('fountain-basin', basin, 56), stone)
  part(group, cylinder(0.785, 0.785, 0.004, 56), WATER, 0, 0.35, 0, false)
  const column: [number, number][] = [
    [0.001, 0.12], [0.2, 0.12], [0.19, 0.2], [0.13, 0.26], [0.1, 0.42], [0.12, 0.56], [0.09, 0.7], [0.11, 0.78], [0.16, 0.84], [0.001, 0.84],
  ]
  part(group, lathe('fountain-column', column, 28), stone)
  const bowl: [number, number][] = [
    [0.001, 0.82], [0.14, 0.83], [0.3, 0.88], [0.4, 0.95], [0.44, 1.0], [0.44, 1.02], [0.42, 1.03], [0.39, 1.0], [0.3, 0.96], [0.001, 0.95],
  ]
  part(group, lathe('fountain-bowl', bowl, 44), stone)
  part(group, cylinder(0.39, 0.39, 0.004, 40), WATER, 0, 0.99, 0, false)
  const stem: [number, number][] = [[0.001, 0.95], [0.08, 0.95], [0.06, 1.05], [0.045, 1.16], [0.06, 1.24], [0.09, 1.28], [0.001, 1.28]]
  part(group, lathe('fountain-stem', stem, 20), stone)
  const cup: [number, number][] = [[0.001, 1.26], [0.1, 1.28], [0.18, 1.33], [0.21, 1.37], [0.2, 1.39], [0.18, 1.37], [0.12, 1.34], [0.001, 1.335]]
  part(group, lathe('fountain-cup', cup, 32), stone)
  part(group, cylinder(0.18, 0.18, 0.004, 28), WATER, 0, 1.365, 0, false)
  part(group, lathe('fountain-finial', [[0.001, 1.33], [0.04, 1.33], [0.03, 1.4], [0.045, 1.45], [0.02, 1.5], [0.001, 1.52]], 14), stone)
  part(group, geo('fountain-bubble', () => new THREE.SphereGeometry(0.03, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), WATER, 0, 1.515, 0, false)
  const water = WATER
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2
    rod(group, v(Math.cos(a) * 0.205, 1.375, Math.sin(a) * 0.205), v(Math.cos(a) * 0.26, 0.99, Math.sin(a) * 0.26), 0.005, water, 5)
  }
  for (let k = 0; k < 24; k++) {
    const a = ((k + 0.5) / 24) * Math.PI * 2
    rod(group, v(Math.cos(a) * 0.44, 1.01, Math.sin(a) * 0.44), v(Math.cos(a) * 0.53, 0.35, Math.sin(a) * 0.53), 0.005, water, 5)
  }
  lilyPad(group, -0.55, 0.32, 0.1, 0.6, 0x4b7a3a, 0.355)
  lilyPad(group, 0.5, -0.45, 0.085, 2.4, 0x5a8a44, 0.355)
  moss(group, 0.68, 0.43, 0.5, 0.05)
  moss(group, -0.82, 0.42, -0.3, 0.04)
  moss(group, 0.2, 0.03, -0.92, 0.05)
  moss(group, 0.14, 0.86, 0.06, 0.03)
  return bake(group)
}

function heronStatue() {
  const group = new THREE.Group()
  const plinth = paint(0xa59d8c, 0.95)
  const bird = paint(0xb8b4a8, 0.9)
  const shade = paint(0xa8a498, 0.9)
  part(group, plank(0.42, 0.06, 0.42, 0.02), plinth, 0, 0.03, 0)
  part(group, plank(0.32, 0.3, 0.32, 0.02), plinth, 0, 0.21, 0)
  part(group, plank(0.38, 0.05, 0.38, 0.015), plinth, 0, 0.385, 0)
  const heron = new THREE.Group()
  heron.position.y = 0.41
  heron.rotation.y = -0.45
  group.add(heron)
  part(heron, plank(0.2, 0.025, 0.12, 0.01), shade, 0, 0.012, 0.02)
  for (const side of [-1, 1]) {
    rod(heron, v(side * 0.03, 0.02, 0.03), v(side * 0.028, 0.3, 0.0), 0.008, bird, 6)
    rod(heron, v(side * 0.028, 0.3, 0.0), v(side * 0.02, 0.4, -0.02), 0.012, bird, 6)
  }
  const body = part(heron, blob(), bird, 0, 0.46, -0.02)
  body.scale.set(0.085, 0.09, 0.19)
  body.rotation.x = -0.45
  for (const side of [-1, 1]) {
    const wing = part(heron, blob(), shade, side * 0.06, 0.47, -0.05)
    wing.scale.set(0.035, 0.075, 0.18)
    wing.rotation.set(-0.5, side * 0.08, 0)
  }
  const tail = part(heron, plank(0.07, 0.015, 0.12, 0.007), shade, 0, 0.4, -0.21)
  tail.rotation.x = -0.6
  tube(heron, 'heron-neck', [v(0, 0.5, 0.12), v(0, 0.6, 0.15), v(0, 0.68, 0.08), v(0, 0.77, 0.07), v(0, 0.84, 0.12)], 0.026, bird)
  const head = part(heron, blob(), bird, 0, 0.855, 0.14)
  head.scale.set(0.034, 0.034, 0.055)
  const beak = part(heron, geo('heron-beak', () => new THREE.ConeGeometry(0.014, 0.16, 8).rotateX(Math.PI / 2)), shade, 0, 0.845, 0.25)
  beak.rotation.x = 0.18
  const plume = part(heron, plank(0.012, 0.008, 0.1, 0.004), shade, 0, 0.865, 0.07)
  plume.rotation.x = 0.35
  for (const side of [-1, 1]) part(heron, nub(0.006), paint(0x5a564e, 0.6), side * 0.022, 0.865, 0.16, false)
  moss(group, 0.14, 0.06, 0.16, 0.05)
  moss(group, -0.15, 0.36, 0.1, 0.03)
  const random = rng(29)
  for (let k = 0; k < 9; k++) {
    const a = 2.2 + k * 0.16
    const blade = part(group, geo('heron-reed', () => new THREE.ConeGeometry(0.012, 1, 5).translate(0, 0.5, 0)), paint(LEAVES[k % 4], 0.8), Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27)
    blade.scale.set(1, 0.3 + random() * 0.25, 1)
    blade.rotation.set(random() * 0.3 - 0.15, 0, random() * 0.3 - 0.15)
    moving(blade, MOVE.stalk)
  }
  return bake(group)
}

function armillary() {
  const group = new THREE.Group()
  const stone = paint(STONE, 0.95)
  const bronze = paint(BRONZE, 0.42)
  const patina = paint(0x7d8a6a, 0.55)
  part(group, plank(0.44, 0.07, 0.44, 0.02), stone, 0, 0.035, 0)
  const column: [number, number][] = [
    [0.001, 0.07], [0.15, 0.07], [0.14, 0.11], [0.1, 0.15], [0.085, 0.3], [0.09, 0.5], [0.1, 0.6], [0.13, 0.65], [0.15, 0.69], [0.001, 0.69],
  ]
  part(group, lathe('armillary-column', column, 28), stone)
  part(group, cylinder(0.17, 0.16, 0.04, 28), stone, 0, 0.71, 0)
  const cradle = new THREE.Group()
  cradle.position.y = 0.73
  group.add(cradle)
  part(cradle, cylinder(0.05, 0.07, 0.04, 16), bronze, 0, 0.02, 0)
  part(cradle, cylinder(0.014, 0.014, 0.08, 8), bronze, 0, 0.08, 0)
  const center = 0.36
  const sphere = new THREE.Group()
  sphere.position.y = center
  sphere.rotation.z = 0.7
  cradle.add(sphere)
  const r = 0.24
  const band = (radius: number, thick: number) => geo(`armillary-band-${radius}-${thick}`, () => new THREE.TorusGeometry(radius, thick, 6, 48))
  part(sphere, band(r, 0.011), bronze, 0, 0, 0)
  const equator = part(sphere, band(r - 0.004, 0.01), bronze, 0, 0, 0)
  equator.rotation.x = Math.PI / 2
  const ecliptic = part(sphere, geo('armillary-ecliptic', () => new THREE.TorusGeometry(r - 0.012, 0.018, 4, 48).scale(1, 1, 0.5)), patina, 0, 0, 0)
  ecliptic.rotation.set(Math.PI / 2 + 0.41, 0, 0)
  for (const y of [-0.095, 0.095]) {
    const tropic = part(sphere, band(Math.sqrt(r * r - y * y) - 0.005, 0.006), bronze, 0, y, 0)
    tropic.rotation.x = Math.PI / 2
  }
  const colure = part(sphere, band(r - 0.008, 0.007), bronze, 0, 0, 0)
  colure.rotation.y = Math.PI / 2
  part(sphere, cylinder(0.006, 0.006, 0.66, 8), bronze, 0, 0, 0)
  part(sphere, geo('armillary-head', () => new THREE.ConeGeometry(0.022, 0.06, 10)), bronze, 0, 0.35, 0)
  for (const turn of [0, Math.PI / 2]) {
    const fin = part(sphere, plank(0.05, 0.07, 0.004, 0.002), patina, 0, -0.3, 0)
    fin.rotation.y = turn
  }
  part(sphere, nub(0.03), bronze, 0, 0, 0)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    const mark = part(sphere, bar(0.006, 0.008, 0.02), paint(0x4a3a26, 0.6), Math.cos(a) * (r - 0.012), 0, Math.sin(a) * (r - 0.012), false)
    mark.rotation.y = -a
  }
  const meridianFoot = part(cradle, ring(0.05, 0.008, Math.PI), bronze, 0, 0.12, 0)
  meridianFoot.rotation.set(-Math.PI / 2, 0, 0)
  moss(group, 0.18, 0.07, 0.17, 0.04)
  return bake(group)
}

function hangingSwing(parent: THREE.Object3D, hook: THREE.Vector3) {
  const group = new THREE.Group()
  parent.add(group)
  return { group, swing: (mesh: THREE.Mesh) => moving(mesh, MOVE.hang, hook, true) }
}

function birdFeeder() {
  const group = new THREE.Group()
  const iron = paint(IRON, 0.45)
  const top = 1.62
  part(group, cylinder(0.09, 0.11, 0.05, 14), paint(STONE, 0.95), 0, 0.025, 0)
  part(group, cylinder(0.014, 0.018, top, 8), iron, 0, top / 2, 0)
  part(group, nub(0.025), iron, 0, top + 0.01, 0)
  for (const side of [-1, 1]) {
    const hookAt = v(side * 0.3, top - 0.05, 0)
    tube(group, `feeder-arm-${side}`, [v(0, top - 0.12, 0), v(side * 0.12, top - 0.02, 0), v(side * 0.24, top + 0.02, 0), v(side * 0.31, top - 0.02, 0), hookAt], 0.009, iron)
    const { group: hanging, swing } = hangingSwing(group, hookAt)
    const x = hookAt.x
    swing(rod(hanging, hookAt, v(x, top - 0.18, 0), 0.003, iron, 4))
    if (side < 0) {
      const sage = paint(DEEP_SAGE, 0.4)
      swing(part(hanging, lathe('feeder-cap', [[0.001, 0.05], [0.07, 0], [0.072, 0.01], [0.05, 0.03], [0.012, 0.06], [0.001, 0.065]], 18), sage, x, top - 0.25, 0))
      swing(part(hanging, cylinder(0.045, 0.045, 0.3, 16), paint(0xc9a46a, 0.95), x, top - 0.41, 0))
      for (const y of [top - 0.27, top - 0.41, top - 0.55]) swing(part(hanging, cylinder(0.048, 0.048, 0.012, 16), sage, x, y, 0, false))
      swing(part(hanging, cylinder(0.075, 0.06, 0.03, 18), sage, x, top - 0.575, 0))
      for (const [y, turn] of [[top - 0.35, 0], [top - 0.49, Math.PI / 2]]) {
        const perch = swing(part(hanging, cylinder(0.004, 0.004, 0.17, 4), iron, x, y, 0, false))
        perch.rotation.set(turn === 0 ? 0 : Math.PI / 2, 0, turn === 0 ? Math.PI / 2 : 0)
      }
      continue
    }
    const wood = paint(HONEY, 0.75)
    const y = top - 0.4
    swing(part(hanging, plank(0.22, 0.02, 0.18, 0.006), wood, x, y - 0.1, 0))
    swing(part(hanging, plank(0.14, 0.16, 0.12, 0.01), paint(0xd9c7a2, 0.95), x, y, 0))
    for (const z of [-0.08, 0.08]) swing(part(hanging, plank(0.2, 0.012, 0.016, 0.004), wood, x, y - 0.08, z))
    for (const s of [-1, 1]) {
      const slab = swing(part(hanging, plank(0.12, 0.016, 0.24, 0.006), paint(DEEP_SAGE, 0.6), x + s * 0.05, y + 0.11, 0))
      slab.rotation.z = -s * 0.6
    }
    swing(rod(hanging, v(x, top - 0.18, 0), v(x, y + 0.14, 0), 0.003, iron, 4))
  }
  const random = rng(15)
  for (let i = 0; i < 18; i++) {
    const seed = part(group, nub(0.008), paint([0x3a2a1e, 0xc9a46a, 0x8a6a42][i % 3], 0.9), (random() - 0.4) * 0.5, 0.004, (random() - 0.5) * 0.35, false)
    seed.scale.y = 0.5
  }
  return bake(group)
}

function birdTable() {
  const group = new THREE.Group()
  const wood = paint(WEATHERED, 0.85)
  const roofing = paint(0x6f8a76, 0.7)
  for (const turn of [0, Math.PI / 2]) {
    const foot = part(group, plank(0.5, 0.05, 0.07, 0.015), wood, 0, 0.025, 0)
    foot.rotation.y = turn
  }
  for (const turn of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    const brace = board(group, v(Math.sin(turn) * 0.2, 0.05, Math.cos(turn) * 0.2), v(Math.sin(turn) * 0.035, 0.32, Math.cos(turn) * 0.035), 0.03, 0.04, wood)
    brace.castShadow = true
  }
  part(group, plank(0.07, 1.1, 0.07, 0.015), wood, 0, 0.6, 0)
  part(group, plank(0.48, 0.03, 0.42, 0.01), wood, 0, 1.16, 0)
  for (const side of [-1, 1]) {
    part(group, plank(0.48, 0.035, 0.02, 0.008), wood, 0, 1.19, side * 0.2)
    part(group, plank(0.02, 0.035, 0.38, 0.008), wood, side * 0.23, 1.19, 0)
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(group, plank(0.035, 0.36, 0.035, 0.008), wood, x * 0.21, 1.35, z * 0.18)
  for (const x of [-0.21, 0.21]) part(group, plank(0.035, 0.035, 0.4, 0.008), wood, x, 1.51, 0)
  const ridge = 1.64
  const pitch = 0.5
  const down = (side: number, d: number, lift: number) => v(side * Math.cos(pitch) * d, ridge - Math.sin(pitch) * d + lift, 0)
  for (const side of [-1, 1]) {
    const slab = part(group, plank(0.34, 0.022, 0.56, 0.008), roofing, 0, 0, 0)
    slab.position.copy(down(side, 0.17, 0))
    slab.rotation.z = -side * pitch
    for (let k = 0; k < 3; k++) {
      const course = part(group, plank(0.11, 0.012, 0.57, 0.004), paint(0x627c69, 0.7), 0, 0, 0, false)
      course.position.copy(down(side, 0.07 + k * 0.105, 0.016))
      course.rotation.z = -side * pitch
    }
  }
  part(group, plank(0.06, 0.04, 0.6, 0.012), paint(0x55705d, 0.7), 0, ridge + 0.01, 0)
  const random = rng(19)
  for (let i = 0; i < 26; i++) {
    const seed = part(group, nub(0.008), paint([0x3a2a1e, 0xc9a46a, 0xe0c88a][i % 3], 0.9), (random() - 0.5) * 0.38, 1.18, (random() - 0.5) * 0.32, false)
    seed.scale.y = 0.5
  }
  const apple = part(group, geo('table-apple', () => new THREE.SphereGeometry(0.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), paint(0xb8402e, 0.5), 0.1, 1.175, 0.05)
  apple.rotation.x = Math.PI
  apple.position.y = 1.225
  part(group, cylinder(0.046, 0.046, 0.004, 14), paint(0xf2e6c4, 0.8), 0.1, 1.176, 0.05, false)
  for (const [x, z] of [[-0.12, 0.08], [-0.09, 0.11], [-0.14, 0.12]]) part(group, nub(0.016), paint(0x5a2a4a, 0.4), x, 1.19, z, false)
  return bake(group)
}

function gnomon(size: number) {
  return geo(`furn-gnomon-${size}`, () => {
    const shape = new THREE.Shape()
    shape.moveTo(-size, 0)
    shape.lineTo(size, 0)
    shape.lineTo(size, size * 1.3)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.005, 0, 0)
  })
}

function sundialPlanter() {
  const group = new THREE.Group()
  const stone = paint(0xb3aa98, 0.95)
  const bronze = paint(BRONZE, 0.45)
  const random = rng(37)
  const bowl: [number, number][] = [
    [0.001, 0], [0.26, 0], [0.28, 0.04], [0.25, 0.07], [0.33, 0.2], [0.4, 0.3], [0.43, 0.34], [0.42, 0.37], [0.38, 0.37], [0.35, 0.33],
    [0.001, 0.31],
  ]
  part(group, lathe('sundial-planter', bowl, 44), stone)
  part(group, cylinder(0.36, 0.36, 0.01, 36), paint(SOIL, 1), 0, 0.33, 0, false)
  const top = 0.53
  part(group, lathe('sundial-planter-stub', [[0.001, 0.3], [0.08, 0.3], [0.06, 0.36], [0.05, 0.46], [0.07, 0.5], [0.09, top - 0.02], [0.001, top - 0.02]], 18), stone)
  part(group, cylinder(DIAL.radius + 0.01, DIAL.radius, 0.02, 32), bronze, 0, top - 0.01, 0)
  part(group, ring(DIAL.radius - 0.002, 0.005), bronze, 0, top + 0.002, 0)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    const mark = part(group, bar(0.006, 0.003, k % 3 ? 0.018 : 0.03), paint(0x4a3a26, 0.6), Math.sin(a) * 0.12, top + 0.001, Math.cos(a) * 0.12, false)
    mark.rotation.y = a
  }
  part(group, gnomon(0.085), bronze, 0, top, 0)
  moving(part(group, wedge(), bronze, 0, top + 0.001, 0, false), MOVE.shadow)
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2
    const r = 0.25
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const thyme = k % 2 === 0
    mound(group, x, 0.35, z, thyme ? 0.1 : 0.08, thyme ? 0x5f7f45 : 0x7a8f62, 0.55)
    dots(group, x, 0.35, z, thyme ? 0.1 : 0.08, 9, thyme ? [0xc9b3e0, 0xe2d4ef] : [0xf4f0e6, 0xf6d36a], random)
  }
  for (const a of [0.9, 3.6]) {
    const curve = [v(Math.cos(a) * 0.36, 0.36, Math.sin(a) * 0.36), v(Math.cos(a) * 0.44, 0.3, Math.sin(a) * 0.44), v(Math.cos(a) * 0.46, 0.18, Math.sin(a) * 0.46)]
    tube(group, `sundial-trail-${a}`, curve, 0.005, paint(0x55542f, 0.9))
    for (let k = 0; k < 6; k++) {
      const at = new THREE.CatmullRomCurve3(curve).getPoint(k / 6)
      const sprig = part(group, vineLeaf(), paint(LEAVES[k % 4], 0.75), at.x, at.y, at.z, false)
      sprig.rotation.set(random(), random() * 6, random())
      sprig.scale.setScalar(0.6)
      moving(sprig, MOVE.flutter)
    }
  }
  moss(group, 0.3, 0.03, 0.12, 0.04)
  return bake(group)
}

function largePlanter() {
  const group = new THREE.Group()
  const paintwork = paint(0x7d8f84, 0.8)
  const shade = paint(0x718378, 0.8)
  const random = rng(43)
  const size = 0.52
  const height = 0.56
  for (const turn of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
    for (let k = 0; k < 5; k++) {
      const across = -size / 2 + 0.06 + k * ((size - 0.12) / 4)
      const stave = part(group, plank(0.088, height - 0.06, 0.024, 0.008), k % 2 ? shade : paintwork, 0, 0.05 + (height - 0.06) / 2, 0)
      stave.position.x = Math.cos(turn) * across + Math.sin(turn) * (size / 2 - 0.012)
      stave.position.z = -Math.sin(turn) * across + Math.cos(turn) * (size / 2 - 0.012)
      stave.rotation.y = turn
    }
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    part(group, plank(0.07, height, 0.07, 0.015), paintwork, (x * size) / 2, height / 2, (z * size) / 2)
    part(group, plank(0.08, 0.05, 0.08, 0.015), paint(0x5c6a61, 0.8), (x * size) / 2, 0.025, (z * size) / 2)
  }
  for (const side of [-1, 1]) {
    part(group, plank(size + 0.1, 0.03, 0.08, 0.01), paintwork, 0, height + 0.015, (side * size) / 2)
    part(group, plank(0.08, 0.03, size + 0.1, 0.01), paintwork, (side * size) / 2, height + 0.015, 0)
  }
  part(group, plank(size - 0.04, 0.02, size - 0.04, 0.01), paint(SOIL, 1), 0, height - 0.01, 0, false)
  rod(group, v(0, height, 0), v(0.01, height + 0.16, 0), 0.025, paint(0x5e4632, 0.9))
  const ball = height + 0.4
  mound(group, 0, ball, 0, 0.29, 0x3f6b35, 0.95)
  for (let i = 0; i < 90; i++) {
    const dir = v(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize()
    const at = v(0, ball, 0).addScaledVector(dir, 0.29 * (0.98 + random() * 0.06))
    const tuft = part(group, leaf(), paint([0x3f6b35, 0x4a7a3a, 0x37602f, 0x55853f][i % 4], 0.8), at.x, at.y, at.z, false)
    tuft.scale.set(0.035, 0.012, 0.025)
    tuft.quaternion.setFromUnitVectors(Y, dir)
  }
  for (const turn of [0.4, 2.6]) {
    const x = Math.cos(turn) * 0.24
    const z = Math.sin(turn) * 0.24
    const curve = [v(x * 0.8, height + 0.02, z * 0.8), v(x * 1.1, height + 0.03, z * 1.1), v(x * 1.2, height - 0.12, z * 1.2), v(x * 1.18, height - 0.3, z * 1.18)]
    tube(group, `planter-ivy-${turn}`, curve, 0.005, paint(0x55542f, 0.9))
    const path = new THREE.CatmullRomCurve3(curve)
    for (let k = 0; k < 9; k++) {
      const at = path.getPoint(k / 9)
      const ivy = part(group, vineLeaf(), paint(LEAVES[k % 4], 0.75), at.x, at.y, at.z, false)
      ivy.rotation.set(random() * 1.5, random() * 6, random())
      ivy.scale.setScalar(0.7)
      moving(ivy, MOVE.flutter)
    }
  }
  return bake(group)
}

function troughPlanter() {
  const group = new THREE.Group()
  const wood = paint(WEATHERED, 0.85)
  const light = paint(0xa98762, 0.85)
  const random = rng(47)
  const length = 1.7
  const depth = 0.42
  const base = 0.3
  const height = 0.3
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(group, plank(0.07, base + height, 0.07, 0.015), wood, (x * (length - 0.07)) / 2, (base + height) / 2, (z * (depth - 0.07)) / 2)
  for (let k = 0; k < 3; k++) {
    const y = base + 0.05 + k * 0.1
    for (const side of [-1, 1]) {
      part(group, plank(length - 0.08, 0.092, 0.025, 0.008), k % 2 ? light : wood, 0, y, (side * depth) / 2)
      part(group, plank(0.025, 0.092, depth - 0.06, 0.008), k % 2 ? wood : light, (side * length) / 2 - side * 0.03, y, 0)
    }
  }
  part(group, plank(length - 0.06, 0.03, depth - 0.04, 0.01), wood, 0, base, 0)
  for (const side of [-1, 1]) {
    part(group, plank(length + 0.04, 0.03, 0.07, 0.01), wood, 0, base + height + 0.015, (side * depth) / 2)
    rail(group, v((side * (length - 0.07)) / 2, 0.08, -depth / 2 + 0.035), v((side * (length - 0.07)) / 2, 0.08, depth / 2 - 0.035), 0.03, light)
  }
  rail(group, v(-length / 2 + 0.04, 0.08, 0), v(length / 2 - 0.04, 0.08, 0), 0.03, light)
  part(group, plank(length - 0.06, 0.02, depth - 0.06, 0.01), paint(SOIL, 1), 0, base + height - 0.02, 0, false)
  const soil = base + height - 0.01
  for (let k = 0; k < 6; k++) {
    const x = -0.68 + k * 0.272
    const z = (random() - 0.5) * 0.06
    mound(group, x, soil + 0.02, z, 0.08, 0x7f9470, 0.45)
    const foot = v(x, soil + 0.05, z)
    for (let s = 0; s < 17; s++) {
      const a = random() * Math.PI * 2
      const spread = 0.2 + random() * 0.35
      const h = 0.26 + random() * 0.14
      const tip = v(x + Math.cos(a) * spread * h * 0.6, soil + 0.05 + h, z + Math.sin(a) * spread * h * 0.6)
      const stem = rod(group, foot, tip, 0.003, paint(0x7d8f62, 0.85), 3)
      moving(stem, MOVE.stalk, foot, true)
      const spike = part(group, cylinder(0.009, 0.012, 0.075, 5), paint(LAVENDER[s % 3], 0.75), tip.x, tip.y, tip.z, false)
      spike.quaternion.copy(stem.quaternion)
      moving(spike, MOVE.stalk, foot, true)
    }
  }
  return bake(group)
}

function lettuce(parent: THREE.Object3D, x: number, y: number, z: number, color: number, random: () => number) {
  for (const [count, reach, lift, size] of [[9, 0.07, 0.6, 1], [6, 0.035, 1.1, 0.8], [3, 0.012, 1.4, 0.65]]) {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + random()
      const holder = new THREE.Group()
      holder.position.set(x, y, z)
      holder.rotation.y = -a
      parent.add(holder)
      const leafy = part(holder, leaf(), paint(color, 0.8), reach, 0.03 * size, 0, false)
      leafy.scale.set(0.07 * size, 0.022 * size, 0.05 * size)
      leafy.rotation.z = lift
      moving(leafy, MOVE.flutter, v(x, y, z), true)
    }
  }
}

function raisedBed() {
  const group = new THREE.Group()
  const cedar = paint(0xb5835a, 0.8)
  const dark = paint(0x9a6b45, 0.8)
  const random = rng(53)
  const length = 1.82
  const depth = 0.84
  const height = 0.3
  for (let k = 0; k < 2; k++) {
    const y = 0.075 + k * 0.15
    for (const side of [-1, 1]) {
      part(group, plank(length, 0.14, 0.04, 0.01), k ? cedar : dark, 0, y, (side * (depth - 0.04)) / 2)
      part(group, plank(0.04, 0.14, depth - 0.08, 0.01), k ? dark : cedar, (side * (length - 0.04)) / 2, y, 0)
    }
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    part(group, plank(0.07, height + 0.06, 0.07, 0.015), dark, (x * (length - 0.06)) / 2, (height + 0.06) / 2, (z * (depth - 0.06)) / 2)
    part(group, cylinder(0.005, 0.05, 0.03, 4), dark, (x * (length - 0.06)) / 2, height + 0.075, (z * (depth - 0.06)) / 2).rotation.y = Math.PI / 4
  }
  for (const side of [-1, 1]) {
    part(group, plank(length - 0.08, 0.025, 0.09, 0.01), cedar, 0, height + 0.012, (side * (depth - 0.09)) / 2)
    part(group, plank(0.09, 0.025, depth - 0.2, 0.01), cedar, (side * (length - 0.09)) / 2, height + 0.012, 0)
  }
  part(group, plank(length - 0.12, 0.02, depth - 0.12, 0.01), paint(SOIL, 1), 0, height - 0.03, 0, false)
  const soil = height - 0.02
  const greens = [0x6f9a45, 0x8ab356, 0x7b4a5a, 0x6f9a45]
  ;[[-0.62, -0.17], [-0.62, 0.17], [-0.3, -0.17], [-0.3, 0.17]].forEach(([x, z], k) => lettuce(group, x, soil, z, greens[k], random))
  for (let k = 0; k < 6; k++) {
    const x = 0.0 + (k % 3) * 0.12
    const z = k < 3 ? -0.14 : 0.14
    const foot = v(x, soil, z)
    part(group, cylinder(0.014, 0.004, 0.02, 6), paint(0xd9772e, 0.7), x, soil + 0.005, z, false)
    for (let s = 0; s < 7; s++) {
      const a = (s / 7) * Math.PI * 2
      const tip = v(x + Math.cos(a) * 0.05, soil + 0.13 + random() * 0.04, z + Math.sin(a) * 0.05)
      moving(rod(group, foot, tip, 0.003, paint(0x5b8a3a, 0.8), 4), MOVE.stalk, foot, true)
      const frond = part(group, leaf(), paint(0x6a9a45, 0.8), tip.x, tip.y, tip.z, false)
      frond.scale.set(0.022, 0.006, 0.03)
      frond.rotation.y = -a
      moving(frond, MOVE.stalk, foot, true)
    }
  }
  for (const [x, z] of [[0.5, -0.17], [0.5, 0.17], [0.72, 0]]) {
    const foot = v(x, soil, z)
    for (let s = 0; s < 6; s++) {
      const a = (s / 6) * Math.PI * 2 + random()
      const tip = v(x + Math.cos(a) * 0.08, soil + 0.2 + random() * 0.06, z + Math.sin(a) * 0.08)
      moving(rod(group, foot, tip, 0.006, paint(s % 2 ? 0xc0392b : 0xe0a23a, 0.6), 5), MOVE.stalk, foot, true)
      const blade = part(group, leaf(), paint(s % 2 ? 0x2f5a2a : 0x3a6a32, 0.75), tip.x, tip.y + 0.02, tip.z, false)
      blade.scale.set(0.05, 0.012, 0.075)
      blade.rotation.set(0.3, -a + Math.PI / 2, 0.5)
      moving(blade, MOVE.stalk, foot, true)
    }
  }
  for (const [x, z] of [[-0.78, 0.33], [0.16, 0.33]]) {
    part(group, plank(0.012, 0.16, 0.012, 0.004), paint(0xd8c49a, 0.9), x, soil + 0.08, z)
    part(group, plank(0.07, 0.035, 0.008, 0.004), paint(0xefe6d2, 0.9), x, soil + 0.16, z + 0.006)
  }
  return bake(group)
}

function pergolaRose(parent: THREE.Object3D, at: THREE.Vector3, color: number, random: () => number) {
  const bloom = part(parent, geo('furn-rose', () => new THREE.SphereGeometry(1, 6, 4)), paint(color, 0.75), at.x, at.y, at.z, false)
  bloom.scale.setScalar(0.035 + random() * 0.012)
  moving(bloom, MOVE.flutter)
}

function climber(parent: THREE.Object3D, key: string, points: THREE.Vector3[], leaves: number, random: () => number, roses: number) {
  const curve = new THREE.CatmullRomCurve3(points)
  part(parent, geo(`furn-vine-${key}`, () => new THREE.TubeGeometry(curve, 32, 0.011, 4)), paint(0x55542f, 0.9), 0, 0, 0, false)
  for (let i = 0; i < leaves; i++) {
    const at = curve.getPoint((i + random() * 0.6) / leaves)
    const foliage = part(parent, vineLeaf(), paint(LEAVES[Math.floor(random() * LEAVES.length)], 0.75), at.x, at.y, at.z, false)
    foliage.rotation.set(random() * 1.2 - 0.3, random() * Math.PI * 2, random() * 0.6 - 0.3)
    foliage.scale.setScalar(0.85 + random() * 0.4)
    moving(foliage, MOVE.flutter)
  }
  for (let i = 0; i < roses; i++) {
    const at = curve.getPoint((i + 0.5 + random() * 0.4) / roses).add(v(random() * 0.06 - 0.03, -0.02, random() * 0.06 - 0.03))
    pergolaRose(parent, at, i % 3 ? 0xf6e4dc : 0xeec2b6, random)
  }
}

function pergola() {
  const group = new THREE.Group()
  const wood = paint(0xa2734a, 0.8)
  const light = paint(0xb08356, 0.8)
  const random = rng(59)
  const corner = 0.76
  const height = 2.42
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    part(group, plank(0.24, 0.06, 0.24, 0.02), paint(STONE, 0.95), x * corner, 0.03, z * corner)
    part(group, plank(0.11, height, 0.11, 0.02), wood, x * corner, height / 2 + 0.04, z * corner)
    for (const [dx, dz] of [[-x, 0], [0, -z]]) board(group, v(x * corner, height - 0.3, z * corner), v(x * corner + dx * 0.32, height + 0.04, z * corner + dz * 0.32), 0.05, 0.06, light)
  }
  for (const z of [-corner, corner]) part(group, plank(2.3, 0.17, 0.09, 0.02), wood, 0, height + 0.12, z)
  for (let k = 0; k < 7; k++) part(group, plank(0.055, 0.13, 2.2, 0.015), light, -0.9 + k * 0.3, height + 0.26, 0)
  for (let k = 0; k < 5; k++) part(group, plank(2.0, 0.04, 0.045, 0.01), wood, 0, height + 0.345, -0.72 + k * 0.36)
  const spiral = (x: number, z: number, turns: number) =>
    Array.from({ length: 12 }, (_, k) => {
      const a = (k / 11) * turns * Math.PI * 2
      return v(x + Math.cos(a) * 0.065, 0.05 + (k / 11) * (height - 0.05), z + Math.sin(a) * 0.065)
    })
  climber(group, 'pergola-a', [...spiral(-corner, corner, 1.6), v(-0.55, height + 0.33, corner), v(-0.2, height + 0.36, 0.5), v(0.1, height + 0.36, 0.1), v(0.3, height + 0.37, -0.3)], 120, random, 14)
  climber(group, 'pergola-b', [...spiral(corner, -corner, 1.4), v(0.55, height + 0.33, -corner), v(0.2, height + 0.36, -0.5), v(-0.2, height + 0.37, -0.2), v(-0.6, height + 0.36, 0.3)], 100, random, 11)
  for (let k = 0; k < 6; k++) {
    const x = -0.6 + k * 0.25 + random() * 0.08
    const z = -0.5 + random() * 1.0
    const top = height + 0.32
    const strand = [v(x, top, z), v(x + 0.02, top - 0.15, z), v(x - 0.01, top - 0.3 - random() * 0.1, z + 0.02)]
    climber(group, `pergola-trail-${k}`, strand, 6, random, k % 2)
  }
  return bake(group)
}

function gazebo() {
  const group = new THREE.Group()
  const white = paint(0xece5d6, 0.75)
  const trim = paint(0xdcd3c1, 0.75)
  const deck = paint(HONEY, 0.8)
  const roofing = paint(0x5b7262, 0.8)
  const ridge = paint(0x4d6354, 0.8)
  const posts = 1.22
  const height = 2.35
  const corners = Array.from({ length: 6 }, (_, k) => (k / 6) * Math.PI * 2 + Math.PI / 6)
  const at = (a: number, r: number, y = 0) => v(Math.sin(a) * r, y, Math.cos(a) * r)
  const hex = (r: number, h: number, y: number, material: THREE.Material, key: string) =>
    part(group, geo(`gazebo-${key}`, () => new THREE.CylinderGeometry(r, r, h, 6).rotateY(Math.PI / 6)), material, 0, y, 0)
  hex(1.42, 0.12, 0.06, paint(0x8f7d66, 0.9), 'plinth')
  hex(1.36, 0.04, 0.14, deck, 'deck')
  for (let k = -6; k <= 6; k++) part(group, bar(0.006, 0.004, 2.2 * Math.sqrt(Math.max(0, 1 - (k / 7.2) ** 2))), paint(0x8d6744, 0.9), k * 0.19, 0.161, 0, false)
  part(group, plank(0.9, 0.08, 0.28, 0.02), deck, 0, 0.04, 1.36)
  corners.forEach((a) => {
    const foot = at(a, posts)
    part(group, plank(0.13, 0.08, 0.13, 0.02), trim, foot.x, 0.2, foot.z)
    part(group, plank(0.1, height, 0.1, 0.02), white, foot.x, 0.16 + height / 2, foot.z)
  })
  // The side facing +z is left open as the way in; benches run round the three at the back.
  corners.forEach((a, k) => {
    const from = at(a, posts)
    const to = at(a + Math.PI / 3, posts)
    const middle = a + Math.PI / 6
    const span = from.distanceTo(to)
    const along = (mesh: THREE.Mesh, y: number, inset = 1) => {
      mesh.position.copy(from.clone().lerp(to, 0.5).multiplyScalar(inset)).setY(y)
      mesh.rotation.y = middle
    }
    along(part(group, plank(span, 0.12, 0.07, 0.015), white, 0, 0, 0), height + 0.1)
    for (const [end, other] of [[from, to], [to, from]]) {
      const inward = other.clone().sub(end).normalize()
      board(group, end.clone().setY(height - 0.22), end.clone().addScaledVector(inward, 0.24).setY(height + 0.05), 0.04, 0.05, trim)
    }
    if (k === 5) return
    for (const y of [0.42, 0.88]) along(part(group, plank(span - 0.08, 0.05, 0.07, 0.015), white, 0, 0, 0), y)
    for (let s = 1; s < 7; s++) part(group, bar(0.035, 0.44, 0.035), trim, 0, 0, 0).position.copy(from.clone().lerp(to, s / 7)).setY(0.65)
    if (k >= 1 && k <= 3) along(part(group, plank(span - 0.2, 0.04, 0.26, 0.012), deck, 0, 0, 0), 0.5, 0.84)
  })
  const eave = height + 0.16
  const courses = 5
  for (let k = 0; k < courses; k++) {
    const r0 = 1.68 * (1 - k / courses)
    const r1 = 1.68 * (1 - (k + 1) / courses) + 0.05
    const h = 0.22
    part(group, geo(`gazebo-course-${k}`, () => new THREE.CylinderGeometry(r1, r0, h, 6).rotateY(Math.PI / 6)), k % 2 ? roofing : paint(0x637a69, 0.8), 0, eave + k * 0.19 + h / 2, 0)
  }
  hex(1.7, 0.05, eave - 0.01, trim, 'fascia')
  corners.forEach((a) => board(group, at(a, 1.72, eave + 0.03), v(0, eave + 1.0, 0), 0.06, 0.05, ridge))
  part(group, geo('gazebo-cupola', () => new THREE.CylinderGeometry(0.16, 0.16, 0.18, 6).rotateY(Math.PI / 6)), white, 0, eave + 1.05, 0)
  part(group, geo('gazebo-cap', () => new THREE.ConeGeometry(0.24, 0.24, 6).rotateY(Math.PI / 6)), roofing, 0, eave + 1.26, 0)
  part(group, lathe('gazebo-finial', [[0.001, 0], [0.03, 0], [0.02, 0.05], [0.04, 0.1], [0.012, 0.18], [0.001, 0.2]], 12), paint(BRONZE, 0.45), 0, eave + 1.36, 0)
  const lantern = height - 0.25
  part(group, cylinder(0.004, 0.004, height + 0.2 - lantern - 0.12, 4), paint(IRON, 0.5), 0, (height + 0.2 + lantern + 0.12) / 2, 0, false)
  part(group, geo('gazebo-lantern-cap', () => new THREE.ConeGeometry(0.1, 0.07, 6)), paint(IRON, 0.5), 0, lantern + 0.12, 0)
  part(group, geo('gazebo-lantern-glass', () => new THREE.CylinderGeometry(0.075, 0.06, 0.16, 6).toNonIndexed()), GLASS, 0, lantern, 0, false)
  part(group, cylinder(0.065, 0.065, 0.02, 6), paint(IRON, 0.5), 0, lantern - 0.09, 0)
  return bake(group, lightPool())
}

function stringLights() {
  const group = new THREE.Group()
  const wood = paint(WEATHERED, 0.85)
  const wire = paint(0x24262a, 0.6)
  const random = rng(61)
  const top = 2.0
  for (const side of [-1, 1]) {
    const x = side * 0.8
    const barrel: [number, number][] = [[0.001, 0], [0.15, 0], [0.17, 0.11], [0.165, 0.22], [0.001, 0.22]]
    part(group, lathe('lights-barrel', barrel, 20), paint(0x8f6440, 0.85), x, 0, 0)
    for (const y of [0.04, 0.18]) part(group, ring(0.165, 0.008), paint(0x3a3634, 0.5), x, y, 0)
    part(group, cylinder(0.155, 0.155, 0.01, 18), paint(SOIL, 1), x, 0.21, 0, false)
    part(group, plank(0.075, top, 0.075, 0.015), wood, x, top / 2 + 0.05, 0)
    part(group, cylinder(0.004, 0.05, 0.05, 4), wood, x, top + 0.075, 0).rotation.y = Math.PI / 4
    part(group, plank(0.16, 0.035, 0.035, 0.01), wood, x - side * 0.05, top - 0.04, 0)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + side
      mound(group, x + Math.cos(a) * 0.08, 0.24, Math.sin(a) * 0.08, 0.07, LEAVES[k % 4], 0.7)
    }
    dots(group, x, 0.25, 0, 0.12, 10, [0xf4f0e6, 0xeec2b6, 0xf6d36a], random)
    tube(group, `lights-trail-${side}`, [v(x + 0.1, 0.24, 0.1), v(x + 0.17, 0.18, 0.13), v(x + 0.19, 0.08, 0.14)], 0.005, paint(0x55542f, 0.9))
  }
  const span = 0.76
  const sag = 0.32
  const height = (x: number) => top - 0.06 - sag * (1 - (x / span) ** 2)
  const points = Array.from({ length: 17 }, (_, k) => v(-span + (k / 16) * 2 * span, height(-span + (k / 16) * 2 * span), 0))
  tube(group, 'lights-wire', points, 0.005, wire)
  for (let k = 1; k < 12; k++) {
    const x = -span + (k / 12) * 2 * span
    const hook = v(x, height(x), 0)
    const swing = (mesh: THREE.Mesh) => moving(mesh, MOVE.hang, hook, true)
    swing(part(group, cylinder(0.013, 0.011, 0.04, 8), wire, x, hook.y - 0.025, 0, false))
    const bulb = swing(part(group, geo('lights-bulb', () => new THREE.SphereGeometry(0.034, 8, 6).scale(1, 1.25, 1).toNonIndexed()), GLASS, x, hook.y - 0.075, 0, false))
    bulb.castShadow = false
  }
  return bake(group, lightPool())
}

function frameLantern(parent: THREE.Object3D, x: number, z: number, h: number, turn: number, frame: THREE.Material) {
  const group = new THREE.Group()
  group.position.set(x, 0, z)
  group.rotation.y = turn
  parent.add(group)
  const w = h * 0.42
  const glass = h * 0.62
  const square = (key: string, top: number, bottom: number, height: number) =>
    geo(`trio-${key}-${top}-${bottom}-${height}`, () => {
      const solid = new THREE.CylinderGeometry(top, bottom, height, 4).rotateY(Math.PI / 4).toNonIndexed()
      solid.computeVertexNormals()
      return solid
    })
  part(group, square('base', w * 0.78, w * 0.8, h * 0.08), frame, 0, h * 0.04, 0)
  part(group, square('glass', w * 0.64, w * 0.64, glass), GLASS, 0, h * 0.08 + glass / 2, 0, false)
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(group, bar(h * 0.04, glass, h * 0.04), frame, (sx * w) / 2.15, h * 0.08 + glass / 2, (sz * w) / 2.15)
  for (const [sx, sz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) part(group, bar(sx ? h * 0.02 : w * 0.9, h * 0.02, sz ? h * 0.02 : w * 0.9), frame, (sx * w) / 2.15, h * 0.08 + glass * 0.5, (sz * w) / 2.15, false)
  part(group, square('rim', w * 0.82, w * 0.82, h * 0.04), frame, 0, h * 0.1 + glass, 0)
  part(group, square('roof', w * 0.12, w * 0.74, h * 0.16), frame, 0, h * 0.2 + glass, 0)
  part(group, geo(`trio-handle-${h}`, () => new THREE.TorusGeometry(h * 0.09, h * 0.012, 6, 16)), frame, 0, h * 0.34 + glass, 0)
}

function lanternTrio() {
  const group = new THREE.Group()
  const iron = paint(IRON, 0.5)
  const wood = paint(HONEY, 0.75)
  const stone = part(group, lumpy(), paint(0xa59d8c, 0.95), 0, 0.03, 0)
  stone.scale.set(0.36, 0.025, 0.3)
  frameLantern(group, -0.1, -0.08, 0.6, 0.3, iron)
  frameLantern(group, 0.17, 0.0, 0.44, -0.4, wood)
  frameLantern(group, -0.04, 0.2, 0.3, 0.9, iron)
  moss(group, 0.26, 0.02, 0.22, 0.04)
  return bake(group, lightPool())
}

function gardenBarrow() {
  const group = new THREE.Group()
  group.scale.setScalar(0.78)
  group.position.x = 0.02
  const wood = paint(TEAK, 0.8)
  const boards = paint(0xb38552, 0.8)
  const iron = paint(0x34383d, 0.5)
  const random = rng(67)
  part(group, plank(0.5, 0.03, 0.4, 0.01), wood, 0.05, 0.34, 0)
  for (const side of [-1, 1]) {
    const flank = part(group, plank(0.56, 0.2, 0.025, 0.008), boards, 0.05, 0.44, side * 0.24)
    flank.rotation.x = side * 0.32
  }
  const front = part(group, plank(0.025, 0.24, 0.52, 0.008), boards, -0.25, 0.45, 0)
  front.rotation.z = -0.55
  part(group, plank(0.025, 0.2, 0.5, 0.008), boards, 0.33, 0.44, 0).rotation.z = 0.25
  part(group, geo('barrow-wheel-rim', () => new THREE.TorusGeometry(0.15, 0.022, 8, 28)), wood, -0.46, 0.16, 0)
  part(group, geo('barrow-tyre-iron', () => new THREE.TorusGeometry(0.168, 0.008, 6, 28)), iron, -0.46, 0.16, 0)
  part(group, cylinder(0.035, 0.035, 0.08, 12), wood, -0.46, 0.16, 0).rotation.x = Math.PI / 2
  for (let k = 0; k < 8; k++) part(group, bar(0.014, 0.29, 0.014), wood, -0.46, 0.16, 0).rotation.z = (k / 8) * Math.PI
  for (const side of [-1, 1]) {
    rail(group, v(-0.46, 0.16, side * 0.05), v(-0.2, 0.33, side * 0.17), 0.04, wood)
    rail(group, v(-0.2, 0.32, side * 0.17), v(0.5, 0.48, side * 0.22), 0.045, wood)
    part(group, cylinder(0.024, 0.024, 0.1, 8), paint(0x5e3d22, 0.8), 0.54, 0.49, side * 0.22).rotation.z = Math.PI / 2 - 0.22
    rail(group, v(0.24, 0.38, side * 0.19), v(0.27, 0, side * 0.2), 0.04, wood)
  }
  const soil = part(group, lumpy(), paint(0x5a3f2c, 1), 0.04, 0.47, 0)
  soil.scale.set(0.27, 0.09, 0.2)
  for (const [x, z, r] of [[-0.1, 0.06, 0.07], [0.14, -0.07, 0.06]]) {
    const top = clayPot(group, x, 0.47, z, r)
    mound(group, x, top + 0.03, z, r * 0.95, LEAVES[1], 0.8)
    dots(group, x, top + 0.03, z, r * 0.95, 7, [0xf4f0e6, 0xeec2b6], random)
  }
  const trowel = new THREE.Group()
  trowel.position.set(0.18, 0.53, 0.09)
  trowel.rotation.set(0.35, 0.4, -0.5)
  group.add(trowel)
  part(trowel, plank(0.05, 0.08, 0.008, 0.004), paint(0x9aa0a6, 0.35), 0, 0, 0)
  part(trowel, cylinder(0.012, 0.014, 0.1, 8), paint(0x8a5a36, 0.6), 0, 0.09, 0)
  for (const [z, turn] of [[0.2, 0.3], [0.24, -0.2]]) {
    const glove = part(group, plank(0.09, 0.02, 0.13, 0.01), paint(SAGE, 0.95), -0.05 + turn * 0.2, 0.56, z)
    glove.rotation.set(-0.4, turn, 0.2)
  }
  return bake(group)
}

function wateringCan(parent: THREE.Object3D, x: number, y: number, z: number, size: number, color: number, turn: number) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.scale.setScalar(size)
  group.rotation.y = turn
  parent.add(group)
  const metal = paint(color, 0.38)
  const body: [number, number][] = [[0.001, 0], [0.098, 0], [0.1, 0.01], [0.09, 0.2], [0.094, 0.205], [0.088, 0.21], [0.001, 0.2]]
  part(group, lathe('can-body', body, 24), metal)
  for (const y of [0.04, 0.16]) part(group, ring(0.097 - y * 0.05, 0.004), metal, 0, y, 0, false)
  part(group, geo('can-handle', () => new THREE.TorusGeometry(0.075, 0.009, 6, 18, Math.PI)), metal, -0.01, 0.2, 0)
  part(group, geo('can-grip', () => new THREE.TorusGeometry(0.06, 0.009, 6, 16, Math.PI)), metal, -0.085, 0.12, 0).rotation.z = Math.PI / 2
  const spout = [v(0.07, 0.04, 0), v(0.16, 0.12, 0), v(0.24, 0.22, 0), v(0.27, 0.26, 0)]
  part(group, geo('can-spout', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spout), 12, 0.012, 8)), metal, 0, 0, 0)
  const rose = part(group, cylinder(0.032, 0.014, 0.035, 14), metal, 0.282, 0.272, 0)
  rose.rotation.z = -0.75
}

function wateringCanStand() {
  const group = new THREE.Group()
  const wood = paint(WEATHERED, 0.85)
  const light = paint(0xa98762, 0.85)
  const random = rng(71)
  for (const side of [-1, 1]) {
    const x = side * 0.3
    board(group, v(x, 0, 0.18), v(x, 0.62, -0.08), 0.04, 0.05, wood)
    board(group, v(x, 0, -0.18), v(x, 0.62, -0.14), 0.04, 0.05, wood)
  }
  for (let k = 0; k < 3; k++) part(group, plank(0.64, 0.025, 0.1, 0.008), k % 2 ? light : wood, 0, 0.27, 0.12 - k * 0.11)
  for (let k = 0; k < 2; k++) part(group, plank(0.64, 0.025, 0.09, 0.008), k % 2 ? light : wood, 0, 0.55, -0.05 - k * 0.1)
  part(group, plank(0.6, 0.04, 0.02, 0.008), wood, 0, 0.1, -0.17)
  wateringCan(group, -0.12, 0.283, 0.03, 1.15, 0xa9b1b5, -0.35)
  wateringCan(group, 0.08, 0.563, -0.1, 0.8, 0x7d9a86, 2.6)
  const top = clayPot(group, 0.17, 0.283, 0.05, 0.075)
  mound(group, 0.17, top + 0.04, 0.05, 0.085, LEAVES[2], 0.8)
  dots(group, 0.17, top + 0.04, 0.05, 0.085, 9, [0xd9534f, 0xe8746a], random)
  part(group, cylinder(0.035, 0.035, 0.05, 14), paint(0xc9b48a, 0.95), -0.2, 0.588, -0.08)
  wateringCan(group, 0.19, 0, 0.24, 0.9, ZINC, -2.2)
  return bake(group)
}

function pottingBench() {
  const group = new THREE.Group()
  const wood = paint(WEATHERED, 0.85)
  const light = paint(0xa98762, 0.85)
  const random = rng(73)
  const length = 1.6
  const depth = 0.54
  const top = 0.84
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tall = z < 0 ? 1.5 : top
    part(group, plank(0.06, tall, 0.06, 0.015), wood, (x * (length - 0.06)) / 2, tall / 2, (z * (depth - 0.06)) / 2)
  }
  for (let k = 0; k < 5; k++) part(group, plank(length, 0.03, 0.1, 0.01), k % 2 ? light : wood, 0, top, depth / 2 - 0.055 - k * 0.107)
  for (let k = 0; k < 4; k++) part(group, plank(length - 0.12, 0.022, 0.1, 0.008), k % 2 ? wood : light, 0, 0.2, depth / 2 - 0.08 - k * 0.12)
  for (let k = 0; k < 9; k++) part(group, plank(0.17, 0.62, 0.02, 0.008), k % 2 ? light : wood, -0.72 + k * 0.18, top + 0.33, -depth / 2 + 0.03)
  part(group, plank(length - 0.04, 0.025, 0.2, 0.008), wood, 0, 1.24, -depth / 2 + 0.13)
  for (const x of [-0.6, 0.6]) {
    const bracket = board(group, v(x, 1.08, -depth / 2 + 0.04), v(x, 1.225, -depth / 2 + 0.2), 0.03, 0.03, wood)
    bracket.castShadow = true
  }
  for (let k = 0; k < 4; k++) clayPot(group, -0.62 + k * 0.03, 0.212 + k * 0.05, 0.05, 0.1 - k * 0.004)
  const sack = part(group, lumpy(), paint(0xc9b48a, 0.95), 0.45, 0.33, 0.02)
  sack.scale.set(0.2, 0.13, 0.15)
  part(group, plank(0.1, 0.02, 0.06, 0.008), paint(0x8a6a42, 0.9), 0.45, 0.47, 0.02)
  for (const [x, r] of [[-0.55, 0.06], [-0.35, 0.05], [0.0, 0.055], [0.32, 0.06], [0.55, 0.05]]) {
    const potTop = clayPot(group, x, 1.252, -depth / 2 + 0.13, r)
    if (x !== 0) mound(group, x, potTop + 0.025, -depth / 2 + 0.13, r * 0.9, LEAVES[Math.round(x * 10 + 10) % 4], 0.85)
  }
  part(group, plank(0.42, 0.06, 0.28, 0.008), paint(0x3f3a36, 0.9), -0.38, top + 0.045, 0.05)
  part(group, plank(0.4, 0.01, 0.26, 0.005), paint(SOIL, 1), -0.38, top + 0.07, 0.05, false)
  for (let i = 0; i < 12; i++) {
    const x = -0.53 + (i % 4) * 0.1
    const z = -0.04 + Math.floor(i / 4) * 0.09
    for (const side of [-1, 1]) {
      const sprout = part(group, leaf(), paint(0x8fbf5a, 0.8), x + side * 0.012, top + 0.1, z, false)
      sprout.scale.set(0.016, 0.005, 0.01)
      sprout.rotation.z = side * 0.5
      moving(sprout, MOVE.flutter)
    }
    part(group, cylinder(0.002, 0.002, 0.03, 4), paint(0x8fbf5a, 0.8), x, top + 0.085, z, false)
  }
  const potTop = clayPot(group, 0.18, top + 0.015, 0.06, 0.09)
  mound(group, 0.18, potTop + 0.04, 0.06, 0.1, LEAVES[0], 0.85)
  dots(group, 0.18, potTop + 0.04, 0.06, 0.1, 10, [0xf4f0e6, 0xeec2b6, 0xc9b3e0], random)
  part(group, cylinder(0.04, 0.04, 0.06, 14), paint(0xc9a46a, 0.95), 0.5, top + 0.045, 0.1)
  part(group, cylinder(0.018, 0.018, 0.062, 10), paint(0x8a6a42, 0.8), 0.5, top + 0.046, 0.1)
  const trowel = new THREE.Group()
  trowel.position.set(0.0, top + 0.022, 0.15)
  trowel.rotation.set(Math.PI / 2, 0, 0.7)
  group.add(trowel)
  part(trowel, plank(0.05, 0.08, 0.008, 0.004), paint(0x9aa0a6, 0.35), 0, 0, 0)
  part(trowel, cylinder(0.012, 0.014, 0.1, 8), paint(0x8a5a36, 0.6), 0, 0.09, 0)
  for (const [x, tines] of [[0.35, 3], [0.62, 0]]) {
    part(group, cylinder(0.008, 0.008, 0.05, 6), paint(0x6b4a2f, 0.8), x, 1.08, -depth / 2 + 0.06, false).rotation.x = Math.PI / 2
    const tool = new THREE.Group()
    tool.position.set(x, 0.98, -depth / 2 + 0.07)
    group.add(tool)
    part(tool, cylinder(0.012, 0.014, 0.12, 8), paint(0x8a5a36, 0.6), 0, 0.06, 0)
    if (tines) for (let t = 0; t < tines; t++) part(tool, bar(0.006, 0.08, 0.006), paint(0x9aa0a6, 0.35), (t - 1) * 0.016, -0.04, 0)
    else part(tool, plank(0.05, 0.08, 0.008, 0.004), paint(0x9aa0a6, 0.35), 0, -0.04, 0)
  }
  return bake(group)
}

function picnicBlanket() {
  const group = new THREE.Group()
  const random = rng(79)
  const across = 12
  const deep = 7
  const cell = 0.13
  const tones = [0xf3ecdc, 0xb9c9b2, 0x7d9a7f]
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < deep; j++) {
      const x = (i - (across - 1) / 2) * cell
      const z = (j - (deep - 1) / 2) * cell
      const square = part(group, bar(cell + 0.002, 0.008, cell + 0.002), paint(tones[(i % 2) + (j % 2)], 0.95), x, 0.008 + 0.006 * Math.sin(i * 1.3 + j * 0.9) * Math.sin(j * 1.7), z, false)
      square.rotation.set(0.04 * Math.sin(i * 2.1 + j), 0, 0.04 * Math.sin(j * 1.9 + i))
      square.receiveShadow = true
    }
  }
  const basket = new THREE.Group()
  basket.position.set(-0.45, 0.012, -0.1)
  basket.rotation.y = 0.25
  group.add(basket)
  const wicker = paint(0xc79a5c, 0.9)
  const weave = paint(0xa77a42, 0.9)
  part(basket, rounded(0.36, 0.18, 0.24, 0.03), wicker, 0, 0.09, 0)
  for (const y of [0.04, 0.09, 0.14]) part(basket, plank(0.365, 0.012, 0.245, 0.005), weave, 0, y, 0, false)
  for (const side of [-1, 1]) {
    const lid = part(basket, plank(0.37, 0.025, 0.125, 0.01), wicker, 0, 0.19, side * 0.062)
    lid.rotation.x = side * 0.06
  }
  part(basket, geo('picnic-handle', () => new THREE.TorusGeometry(0.1, 0.01, 6, 16, Math.PI)), weave, 0, 0.2, 0)
  part(basket, plank(0.1, 0.03, 0.02, 0.008), paint(0x6b4a2f, 0.6), 0, 0.165, 0.123)
  const bottle: [number, number][] = [[0.001, 0], [0.035, 0], [0.037, 0.13], [0.02, 0.17], [0.013, 0.22], [0.015, 0.23], [0.001, 0.23]]
  part(group, lathe('picnic-bottle', bottle, 14), paint(0x6f8f6a, 0.15), -0.15, 0.012, 0.22)
  part(group, cylinder(0.016, 0.016, 0.02, 10), paint(0xd8c49a, 0.8), -0.15, 0.25, 0.22)
  const cream = paint(CREAM, 0.4)
  for (const [x, z] of [[0.05, 0.25], [0.15, 0.2]]) {
    part(group, lathe('furn-mug', [[0.001, 0], [0.03, 0], [0.036, 0.06], [0.032, 0.06], [0.026, 0.008], [0.001, 0.008]], 14), cream, x, 0.012, z)
  }
  const bowl: [number, number][] = [[0.001, 0], [0.04, 0], [0.07, 0.03], [0.08, 0.055], [0.074, 0.056], [0.06, 0.035], [0.001, 0.03]]
  part(group, lathe('picnic-bowl', bowl, 20), cream, 0.3, 0.012, -0.05)
  for (let i = 0; i < 9; i++) {
    const a = random() * Math.PI * 2
    const r = random() * 0.04
    part(group, nub(0.016), paint(0xc0392b, 0.45), 0.3 + Math.cos(a) * r, 0.06 + random() * 0.01, -0.05 + Math.sin(a) * r, false)
  }
  const book = part(group, plank(0.16, 0.03, 0.12, 0.006), paint(0x5f7f95, 0.7), 0.5, 0.025, 0.18)
  book.rotation.y = -0.4
  part(group, plank(0.15, 0.026, 0.112, 0.004), paint(0xf2ead6, 0.9), 0.505, 0.026, 0.18, false).rotation.y = -0.4
  const napkin = part(group, plank(0.14, 0.012, 0.14, 0.004), paint(0xf6efe2, 0.95), 0.08, 0.018, -0.18)
  napkin.rotation.y = 0.5
  return bake(group)
}

const mailboxShape = () =>
  geo('mailbox-body', () => {
    const shape = new THREE.Shape()
    shape.moveTo(-0.1, 0)
    shape.lineTo(0.1, 0)
    shape.lineTo(0.1, 0.12)
    shape.absarc(0, 0.12, 0.1, 0, Math.PI, false)
    shape.lineTo(-0.1, 0)
    return new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -0.21)
  })

function mailbox() {
  const group = new THREE.Group()
  const wood = paint(WEATHERED, 0.85)
  const random = rng(83)
  part(group, plank(0.085, 1.0, 0.085, 0.018), wood, 0, 0.5, 0)
  part(group, cylinder(0.006, 0.07, 0.04, 4), wood, 0, 1.03, -0.0).rotation.y = Math.PI / 4
  part(group, plank(0.14, 0.035, 0.46, 0.01), wood, 0, 0.98, 0.02)
  board(group, v(0, 0.78, 0.04), v(0, 0.96, 0.18), 0.05, 0.035, wood)
  const box = paint(DEEP_SAGE, 0.5)
  part(group, mailboxShape(), box, 0, 1.0, 0.02)
  const door = part(group, geo('mailbox-door', () => {
    const shape = new THREE.Shape()
    shape.moveTo(-0.105, 0)
    shape.lineTo(0.105, 0)
    shape.lineTo(0.105, 0.12)
    shape.absarc(0, 0.12, 0.105, 0, Math.PI, false)
    shape.lineTo(-0.105, 0)
    return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: 16 })
  }), paint(0x56705f, 0.5), 0, 0.995, 0.235)
  door.castShadow = true
  part(group, cylinder(0.012, 0.012, 0.02, 10), paint(0xc9a868, 0.35), 0, 1.13, 0.255).rotation.x = Math.PI / 2
  const flag = new THREE.Group()
  flag.position.set(0.112, 1.08, 0.06)
  flag.rotation.z = -0.1
  group.add(flag)
  part(flag, cylinder(0.012, 0.012, 0.012, 10), paint(IRON, 0.5), 0, 0, 0).rotation.z = Math.PI / 2
  part(flag, plank(0.012, 0.2, 0.02, 0.004), paint(0xb5583c, 0.55), 0.006, 0.08, 0)
  part(flag, plank(0.012, 0.07, 0.1, 0.006), paint(0xb5583c, 0.55), 0.006, 0.16, -0.05)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2
    mound(group, Math.cos(a) * 0.12, 0.06, Math.sin(a) * 0.12, 0.09, LEAVES[k % 4], 0.75)
  }
  for (let k = 0; k < 7; k++) {
    const a = random() * Math.PI * 2
    const r = 0.1 + random() * 0.08
    const h = 0.16 + random() * 0.12
    const foot = v(Math.cos(a) * r * 0.6, 0.05, Math.sin(a) * r * 0.6)
    const tip = v(Math.cos(a) * r, h, Math.sin(a) * r)
    moving(rod(group, foot, tip, 0.003, paint(0x5b8a3a, 0.8), 4), MOVE.stalk, foot, true)
    const daisy = new THREE.Group()
    daisy.position.copy(tip)
    daisy.rotation.set(random() * 0.6 - 0.3, random() * 3, random() * 0.6 - 0.3)
    group.add(daisy)
    for (let p = 0; p < 8; p++) {
      const petal = part(daisy, leaf(), paint(0xf6f1e4, 0.7), Math.cos((p / 8) * Math.PI * 2) * 0.022, 0, Math.sin((p / 8) * Math.PI * 2) * 0.022, false)
      petal.scale.set(0.02, 0.004, 0.008)
      petal.rotation.y = -(p / 8) * Math.PI * 2
      moving(petal, MOVE.stalk, foot, true)
    }
    moving(part(daisy, nub(0.01), paint(0xe8b82a, 0.6), 0, 0.004, 0, false), MOVE.stalk, foot, true)
  }
  return bake(group)
}

const builders: Record<FurnitureKey, () => Baked> = {
  mailbox,
  garden_chair: gardenChair,
  garden_table: gardenTable,
  picnic_blanket: picnicBlanket,
  raised_bed: raisedBed,
  watering_can_stand: wateringCanStand,
  adirondack_chair: adirondackChair,
  large_planter: largePlanter,
  bird_feeder: birdFeeder,
  garden_barrow: gardenBarrow,
  bistro_set: bistroSet,
  trough_planter: troughPlanter,
  lantern_trio: lanternTrio,
  parasol,
  fire_pit: firePit,
  potting_bench: pottingBench,
  bird_table: birdTable,
  string_lights: stringLights,
  sundial_planter: sundialPlanter,
  porch_swing: porchSwing,
  heron_statue: heronStatue,
  hammock_stand: hammockStand,
  armillary,
  pergola,
  fountain,
  gazebo,
}
const built = new Map<FurnitureKey, Baked>()

// Built once per page and shared by every placement; nothing here is ever disposed.
export function furnitureModel(key: FurnitureKey) {
  let found = built.get(key)
  if (!found) {
    found = builders[key]()
    built.set(key, found)
  }
  return found
}
