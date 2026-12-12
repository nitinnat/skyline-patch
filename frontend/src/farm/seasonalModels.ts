import * as THREE from 'three'
import { authoredLiving } from './decorModels'
import { cylinder, geo, lathe, paint, part, rounded } from './farmModels'
import { type Baked, bake, bar, bead, blob, ember, GLASS, LEAVES, lightPool, MOVE, moss, moving, rng } from './livingModels'

export const SEASONAL = [
  'blossom_planter',
  'birdhouse',
  'bulb_basket',
  'deck_chair',
  'hammock',
  'citrus_crate',
  'pumpkin_stack',
  'leaf_pile',
  'wheelbarrow',
  'frosted_evergreen',
  'brazier',
  'woodpile',
] as const
export type SeasonalKey = (typeof SEASONAL)[number]
export const isSeasonal = (key: string): key is SeasonalKey => SEASONAL.some((seasonal) => seasonal === key)

export const BRAZIER_FIRE = 0xff6a1a

const DARK_WOOD = 0x6b4a2f
const SOIL = 0x4a3426
const SNOW = 0xf2f6f8
export const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const smooth = (key: string, r: number) => geo(`seasonal-smooth-${key}`, () => new THREE.SphereGeometry(r, 16, 11))

// A square-section rod from one point to another.
export function beam(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, size: number, material: THREE.Material) {
  const along = to.clone().sub(from)
  const mesh = part(parent, rounded(size, along.length(), size, size / 3), material)
  mesh.position.copy(from).addScaledVector(along, 0.5)
  mesh.quaternion.setFromUnitVectors(v(0, 1, 0), along.normalize())
  return mesh
}

export function tube(parent: THREE.Object3D, key: string, points: THREE.Vector3[], radius: number, material: THREE.Material) {
  const curve = new THREE.CatmullRomCurve3(points)
  return part(parent, geo(`seasonal-tube-${key}`, () => new THREE.TubeGeometry(curve, 24, radius, 6)), material, 0, 0, 0, false)
}

// A cloth strip across x from x0 to x1, laid along a curve in the yz plane and cupped up towards its edges.
function strip(key: string, curve: THREE.Curve<THREE.Vector3>, x0: number, x1: number, cup = 0) {
  return geo(`seasonal-strip-${key}`, () => {
    const box = new THREE.BoxGeometry(x1 - x0, 0.014, 1, 2, 1, 24)
    const position = box.getAttribute('position')
    const at = new THREE.Vector3()
    const tangent = new THREE.Vector3()
    for (let i = 0; i < position.count; i++) {
      const s = position.getZ(i) + 0.5
      curve.getPointAt(s, at)
      curve.getTangentAt(s, tangent)
      const x = position.getX(i) + (x0 + x1) / 2
      const lift = cup * (x / 0.3) ** 2
      position.setXYZ(i, x, at.y + tangent.z * position.getY(i) + lift, at.z - tangent.y * position.getY(i))
    }
    box.computeVertexNormals()
    return box
  })
}

export function stripes(parent: THREE.Object3D, key: string, curve: THREE.Curve<THREE.Vector3>, half: number, colors: number[], cup = 0) {
  const width = (half * 2) / colors.length
  colors.forEach((color, k) => {
    const x0 = -half + k * width
    part(parent, strip(`${key}-${k}`, curve, x0, x0 + width, cup), paint(color, 0.9))
  })
}

function planterBox(parent: THREE.Object3D, size: number, height: number) {
  const planks = [paint(0xa8784c, 0.85), paint(0x9b6b43, 0.85), paint(0xb38552, 0.85)]
  const row = height / 3
  for (let k = 0; k < 3; k++) {
    const y = (k + 0.5) * row
    for (const side of [-1, 1]) {
      part(parent, bar(size, row - 0.012, 0.04), planks[(k + side + 3) % 3], 0, y, side * (size / 2 - 0.02))
      part(parent, bar(0.04, row - 0.012, size - 0.08), planks[(k + 2) % 3], side * (size / 2 - 0.02), y, 0)
    }
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    part(parent, rounded(0.07, height + 0.04, 0.07, 0.015), paint(DARK_WOOD), (x * size) / 2, (height + 0.04) / 2, (z * size) / 2)
    const cap = part(parent, cylinder(0.005, 0.055, 0.04, 4), paint(DARK_WOOD), (x * size) / 2, height + 0.06, (z * size) / 2)
    cap.rotation.y = Math.PI / 4
  }
  part(parent, rounded(size - 0.06, 0.03, size - 0.06, 0.01), paint(SOIL, 1), 0, height - 0.03, 0, false)
}

export const lumpy = () =>
  geo('seasonal-lumpy', () => {
    const sphere = new THREE.SphereGeometry(1, 14, 10)
    const position = sphere.attributes.position
    const at = new THREE.Vector3()
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i)
      at.multiplyScalar(1 + 0.09 * Math.sin(at.x * 7 + at.y * 3) * Math.cos(at.z * 6 - at.y * 4))
      position.setXYZ(i, at.x, at.y, at.z)
    }
    sphere.computeVertexNormals()
    return sphere
  })

const petal = () => geo('seasonal-petal', () => new THREE.SphereGeometry(1, 5, 3))

const PINKS = [0xf6c1d1, 0xf2a9bf, 0xfbd9e3, 0xeb93ae, 0xfff4f7]

function blossomPlanter() {
  const group = new THREE.Group()
  const random = rng(31)
  planterBox(group, 0.6, 0.36)
  const bark = paint(0x5e4632, 0.9)
  tube(group, 'blossom-trunk', [v(0, 0.33, 0), v(0.025, 0.55, 0.01), v(-0.01, 0.78, 0), v(0.01, 0.95, 0)], 0.028, bark)
  const limbs: [number, number, number][] = [[0.24, 1.08, 0.05], [-0.2, 1.1, 0.12], [0.04, 1.2, -0.2], [-0.08, 1.04, -0.12]]
  limbs.forEach(([x, y, z], k) => tube(group, `blossom-limb-${k}`, [v(0, 0.9, 0), v(x * 0.5, (0.9 + y) / 2 + 0.03, z * 0.5), v(x, y, z)], 0.014, bark))
  const masses: [number, number, number, number, number][] = [
    [0, 1.1, 0, 0.27, 0xeca2b8],
    [0.15, 1.2, 0.06, 0.18, 0xf6c4d3],
    [-0.15, 1.15, -0.05, 0.2, 0xe697ae],
    [0.02, 1.27, -0.1, 0.16, 0xf8d0dc],
    [-0.06, 1.02, 0.15, 0.15, 0xf2b3c6],
  ]
  for (const [x, y, z, r, color] of masses) {
    const mass = part(group, lumpy(), paint(color, 0.8), x, y, z)
    mass.scale.set(r, r * 0.85, r)
  }
  for (let i = 0; i < 120; i++) {
    const [cx, cy, cz, r] = masses[i % masses.length]
    const dir = v(random() * 2 - 1, random() * 1.6 - 0.5, random() * 2 - 1).normalize()
    const at = v(cx, cy, cz).addScaledVector(dir, r * 0.98)
    const leaf = i % 6 === 0
    const bloom = part(group, petal(), paint(leaf ? LEAVES[i % 4] : PINKS[i % PINKS.length], 0.7), at.x, at.y, at.z, false)
    bloom.scale.set(leaf ? 0.026 : 0.024, 0.012, leaf ? 0.016 : 0.024)
    bloom.quaternion.setFromUnitVectors(v(0, 1, 0), dir)
    moving(bloom, MOVE.flutter, v(0, -2, 0))
  }
  for (let i = 0; i < 9; i++) {
    const petal = part(group, blob(), paint(PINKS[i % PINKS.length], 0.7), random() * 0.44 - 0.22, 0.35, random() * 0.44 - 0.22, false)
    petal.scale.set(0.022, 0.004, 0.015)
    petal.rotation.y = random() * Math.PI
  }
  return bake(group)
}

function crocus(parent: THREE.Object3D, x: number, z: number, color: number, turn: number) {
  part(parent, cylinder(0.005, 0.006, 0.08, 5), paint(0x5b8a45, 0.8), x, 0.04, z, false)
  const cup = part(parent, lathe('crocus', [[0.001, 0], [0.018, 0.008], [0.026, 0.035], [0.022, 0.055], [0.001, 0.04]], 10), paint(color, 0.6), x, 0.08, z)
  cup.rotation.set(0.15, turn, 0.1)
  for (const side of [-1, 1]) {
    const blade = part(parent, blob(), paint(0x4d7d3c, 0.8), x + side * 0.012, 0.05, z, false)
    blade.scale.set(0.006, 0.05, 0.012)
    blade.rotation.z = side * 0.25
  }
}

function birdhouse() {
  const group = new THREE.Group()
  const cream = paint(0xf0e2c4, 0.8)
  const trim = paint(0x6f9fb3, 0.7)
  part(group, cylinder(0.11, 0.13, 0.06, 14), paint(0xa59d90, 0.95), 0, 0.03, 0)
  part(group, rounded(0.075, 1.15, 0.075, 0.02), paint(0x8a6646), 0, 0.6, 0)
  part(group, rounded(0.2, 0.03, 0.22, 0.01), paint(0x8a6646), 0, 1.16, 0)
  part(group, rounded(0.26, 0.28, 0.24, 0.02), cream, 0, 1.31, 0)
  const gable = part(group, geo('birdhouse-gable', () => new THREE.CylinderGeometry(0.15, 0.15, 0.235, 3).rotateX(-Math.PI / 2)), cream, 0, 1.47, 0)
  gable.scale.y = 0.55
  for (const side of [-1, 1]) {
    const slab = part(group, rounded(0.2, 0.025, 0.32, 0.008), trim, side * 0.075, 1.505, 0)
    slab.rotation.z = -side * 0.62
  }
  part(group, cylinder(0.012, 0.012, 0.34, 6), paint(0x4f7a8a, 0.7), 0, 1.565, 0).rotation.x = Math.PI / 2
  part(group, cylinder(0.042, 0.042, 0.012, 18), paint(0x2a1d14, 1), 0, 1.33, 0.121, false).rotation.x = Math.PI / 2
  part(group, cylinder(0.05, 0.05, 0.01, 18), trim, 0, 1.33, 0.119, false).rotation.x = Math.PI / 2
  part(group, cylinder(0.008, 0.008, 0.07, 6), paint(DARK_WOOD), 0, 1.255, 0.155, false).rotation.x = Math.PI / 2
  const random = rng(5)
  for (let k = 0; k < 4; k++) {
    const twig = part(group, bar(0.006, 0.006, 0.07), paint(0x9a7a50, 0.9), random() * 0.04 - 0.02, 1.31 + random() * 0.02, 0.13, false)
    twig.rotation.set(random() - 0.5, random() * 2, random() - 0.5)
  }
  for (let k = 0; k < 4; k++) {
    const flower = part(group, smooth('house-flower', 0.03), paint([0xf4c64f, 0xffffff, 0xef7aa5, 0xf4c64f][k], 0.6), 0, 0, 0, false)
    flower.position.set(-0.06 + k * 0.04, 1.165, 0.08 - (k % 2) * 0.05)
    flower.scale.y = 0.6
  }
  const colors = [0xa77ae8, 0xf1e8f4, 0xc9a0f0, 0xf4c64f, 0xa77ae8]
  colors.forEach((color, k) => crocus(group, Math.cos(k * 1.3) * 0.18, Math.sin(k * 1.3) * 0.16 + 0.04, color, k))
  moss(group, -0.12, 0.06, -0.08, 0.04)
  return bake(group)
}

function bulbBasket() {
  const group = new THREE.Group()
  const wicker = paint(0xc79a5c, 0.9)
  const dark = paint(0xa77a42, 0.9)
  part(group, lathe('basket', [[0.001, 0], [0.19, 0], [0.24, 0.12], [0.26, 0.22], [0.25, 0.235], [0.238, 0.225]], 28), wicker)
  for (const [y, r] of [[0.04, 0.205], [0.09, 0.222], [0.14, 0.24], [0.19, 0.253], [0.228, 0.258]]) {
    part(group, geo(`basket-ring-${r}`, () => new THREE.TorusGeometry(r, 0.011, 5, 28).rotateX(Math.PI / 2)), y > 0.22 ? dark : wicker, 0, y, 0, false)
  }
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2
    const rib = part(group, bar(0.012, 0.23, 0.01), dark, Math.cos(a) * 0.226, 0.115, Math.sin(a) * 0.226, false)
    rib.rotation.set(0, -a, 0)
    rib.rotateZ(-0.27)
  }
  part(group, geo('basket-handle', () => new THREE.TorusGeometry(0.235, 0.014, 6, 24, Math.PI)), dark, 0, 0.23, 0)
  part(group, cylinder(0.245, 0.24, 0.02, 24), paint(SOIL, 1), 0, 0.205, 0, false)
  const random = rng(17)
  for (const [x, z] of [[0.12, 0.1], [-0.13, 0.08], [0.02, -0.15]]) {
    const bulb = part(group, lathe('bulb', [[0.001, 0], [0.035, 0.015], [0.04, 0.035], [0.02, 0.07], [0.004, 0.09], [0.001, 0.09]], 10), paint(0xc9a27a, 0.9), x, 0.225, z)
    bulb.rotation.z = random() * 0.4 - 0.2
    part(group, cylinder(0.003, 0.006, 0.07, 5), paint(0x8fbf5a, 0.8), x, 0.34, z, false)
  }
  const blooms: [number, number, number, number, 'tulip' | 'daffodil'][] = [
    [-0.05, 0.02, 0.36, 0xe8505e, 'tulip'],
    [0.09, -0.04, 0.32, 0xf6cf3a, 'daffodil'],
    [-0.12, -0.06, 0.29, 0xf58fae, 'tulip'],
    [0.03, 0.12, 0.27, 0xa77ae8, 'tulip'],
    [-0.02, -0.12, 0.31, 0xfff1b0, 'daffodil'],
    [0.14, 0.06, 0.25, 0xe8505e, 'tulip'],
    [-0.15, 0.09, 0.24, 0xf6cf3a, 'daffodil'],
  ]
  for (const [x, z, h, color, kind] of blooms) {
    const base = v(x, 0.23, z)
    const sway = (mesh: THREE.Mesh) => moving(mesh, MOVE.stalk, base, true)
    sway(part(group, cylinder(0.006, 0.008, h, 6), paint(0x4f8a3a, 0.8), x, 0.23 + h / 2, z, false))
    for (const side of [-1, 1]) {
      const leaf = part(group, blob(), paint(LEAVES[(side + 1) % 4], 0.75), x + side * 0.02, 0.23 + h * 0.3, z, false)
      leaf.scale.set(0.01, h * 0.35, 0.028)
      leaf.rotation.set(random() * 0.3, random() * Math.PI, side * 0.32)
      sway(leaf)
    }
    if (kind === 'tulip') {
      sway(part(group, lathe('tulip', [[0.001, 0], [0.03, 0.01], [0.042, 0.045], [0.036, 0.085], [0.028, 0.09], [0.001, 0.07]], 12), paint(color, 0.55), x, 0.23 + h, z))
      continue
    }
    const head = new THREE.Group()
    head.position.set(x, 0.23 + h, z)
    head.rotation.set(1.1, random() * Math.PI * 2, 0)
    group.add(head)
    for (let k = 0; k < 6; k++) {
      const petal = part(head, blob(), paint(color, 0.6), Math.cos((k / 6) * Math.PI * 2) * 0.026, 0, Math.sin((k / 6) * Math.PI * 2) * 0.026, false)
      petal.scale.set(0.024, 0.005, 0.014)
      petal.rotation.y = -(k / 6) * Math.PI * 2
      sway(petal)
    }
    sway(part(head, cylinder(0.016, 0.011, 0.04, 10), paint(0xf08a24, 0.55), 0, 0.02, 0, false))
  }
  return bake(group)
}

function deckChair() {
  const group = new THREE.Group()
  const wood = paint(0xc89a66, 0.75)
  for (const x of [-0.3, 0.3]) {
    beam(group, v(x, 0, 0.36), v(x, 0.98, -0.3), 0.04, wood)
    beam(group, v(x * 0.88, 0, -0.36), v(x * 0.88, 0.43, 0.3), 0.04, wood)
    beam(group, v(x, 0.55, -0.01), v(x, 0.55, 0.3), 0.035, wood)
  }
  beam(group, v(-0.3, 0.97, -0.29), v(0.3, 0.97, -0.29), 0.035, wood)
  beam(group, v(-0.27, 0.42, 0.3), v(0.27, 0.42, 0.3), 0.035, wood)
  beam(group, v(-0.27, 0.05, -0.34), v(0.27, 0.05, -0.34), 0.03, wood)
  const sling = new THREE.CatmullRomCurve3([v(0, 0.95, -0.28), v(0, 0.62, -0.13), v(0, 0.37, 0.1), v(0, 0.43, 0.3)])
  stripes(group, 'chair', sling, 0.27, [0x2f5f8f, 0xf3ead6, 0x2f5f8f, 0xf3ead6, 0x2f5f8f, 0xf3ead6, 0x2f5f8f])
  const hat = new THREE.Group()
  hat.position.set(0.05, 0.43, 0.12)
  hat.rotation.set(-0.25, 0.4, 0.05)
  group.add(hat)
  const straw = paint(0xe2c27a, 0.9)
  part(hat, cylinder(0.13, 0.13, 0.008, 28), straw)
  part(hat, lathe('hat-crown', [[0.07, 0], [0.072, 0.04], [0.06, 0.07], [0.001, 0.075]], 20), straw)
  part(hat, cylinder(0.073, 0.073, 0.016, 20), paint(0xc8453a, 0.7), 0, 0.012, 0, false)
  part(group, cylinder(0.03, 0.026, 0.1, 14), paint(0xfdf3c4, 0.3), 0.4, 0.05, 0.28)
  part(group, cylinder(0.022, 0.022, 0.004, 12), paint(0xf2d33c, 0.5), 0.4, 0.102, 0.28, false).rotation.z = 0.5
  return bake(group)
}

function hammock() {
  const group = new THREE.Group()
  const post = paint(0x8a6646, 0.85)
  const rope = paint(0xd8c49a, 0.95)
  const pivot = v(0, 1.0, 0)
  const rock = (mesh: THREE.Mesh) => moving(mesh, MOVE.rock, pivot, true)
  for (const side of [-1, 1]) {
    part(group, rounded(0.11, 1.18, 0.11, 0.025), post, side * 0.9, 0.59, 0)
    part(group, rounded(0.2, 0.06, 0.2, 0.02), paint(0xa59d90, 0.95), side * 0.9, 0.03, 0)
    part(group, cylinder(0.005, 0.07, 0.05, 4), post, side * 0.9, 1.2, 0).rotation.y = Math.PI / 4
    rock(part(group, rounded(0.035, 0.035, 0.62, 0.01), post, side * 0.6, 0.83, 0))
    for (const z of [-0.28, 0, 0.28]) rock(beam(group, v(side * 0.86, 1.08, 0), v(side * 0.6, 0.84, z), 0.012, rope))
  }
  const bed = new THREE.Group()
  bed.rotation.y = Math.PI / 2
  group.add(bed)
  const curve = new THREE.CatmullRomCurve3([v(0, 0.82, -0.6), v(0, 0.58, -0.3), v(0, 0.5, 0), v(0, 0.58, 0.3), v(0, 0.82, 0.6)])
  stripes(bed, 'hammock', curve, 0.29, [0xe0664c, 0xf3ead6, 0x3f8f8a, 0xf3ead6, 0xe0664c, 0xf3ead6, 0x3f8f8a], 0.07)
  bed.traverse((child) => {
    if (child instanceof THREE.Mesh) rock(child)
  })
  const pillow = part(group, blob(), paint(0xf6efe2, 0.9), 0.4, 0.66, 0)
  pillow.scale.set(0.09, 0.05, 0.17)
  pillow.rotation.z = -0.35
  rock(pillow)
  const book = part(group, rounded(0.12, 0.025, 0.09, 0.008), paint(0x3f6b8a, 0.7), -0.1, 0.53, 0.04)
  book.rotation.y = 0.4
  rock(book)
  return bake(group)
}

const citrus = () => geo('seasonal-citrus', () => new THREE.SphereGeometry(1, 12, 8))

function citrusCrate() {
  const group = new THREE.Group()
  const slat = paint(0xd1a26e, 0.85)
  const corner = paint(0xa7774a, 0.85)
  const [w, h, d] = [0.52, 0.28, 0.38]
  for (const y of [0.05, 0.13, 0.22]) {
    for (const side of [-1, 1]) {
      part(group, bar(w, 0.06, 0.02), slat, 0, y, side * (d / 2))
      part(group, bar(0.02, 0.06, d), slat, side * (w / 2), y, 0)
    }
  }
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) part(group, rounded(0.04, h, 0.04, 0.01), corner, (x * w) / 2, h / 2, (z * d) / 2)
  part(group, rounded(w, 0.02, d, 0.008), slat, 0, 0.02, 0)
  const random = rng(11)
  const oranges = [0xf08a24, 0xf39a2c, 0xec7f1e]
  for (let i = 0; i < 16; i++) {
    const x = ((i % 4) - 1.5) * 0.11 + random() * 0.02 - 0.01
    const z = (Math.floor(i / 4) % 3 - 1) * 0.11 + random() * 0.02
    const y = i < 12 ? 0.27 : 0.33
    const fruit = part(group, citrus(), paint(oranges[i % 3], 0.55), i < 12 ? x : x * 0.6 + 0.05, y, i < 12 ? z : z * 0.5)
    fruit.scale.setScalar(0.058)
  }
  for (let i = 0; i < 4; i++) {
    const lemon = part(group, citrus(), paint(0xf2d33c, 0.5), -0.15 + i * 0.05, 0.33 + (i % 2) * 0.02, -0.05 + (i % 2) * 0.08)
    lemon.scale.set(0.068, 0.05, 0.05)
    lemon.rotation.y = random()
  }
  for (const [x, y, z] of [[0.05, 0.39, 0.0], [0.13, 0.34, 0.1], [-0.08, 0.38, 0.04]]) {
    const leaf = part(group, blob(), paint(0x3f6b35, 0.6), x, y, z, false)
    leaf.scale.set(0.035, 0.006, 0.016)
    leaf.rotation.y = random() * 3
    part(group, bead(0.007), paint(0x4a3a26, 0.8), x - 0.02, y - 0.004, z, false)
  }
  const loose: [number, number, number][] = [[0.18, 0.055, 0.3], [-0.2, 0.05, 0.28]]
  loose.forEach(([x, y, z], k) => part(group, citrus(), paint(k ? 0xf2d33c : 0xf08a24, 0.55), x, y, z).scale.setScalar(0.055))
  return bake(group)
}

function pumpkinShape(lobes: number) {
  return geo(`pumpkin-${lobes}`, () => {
    const sphere = new THREE.SphereGeometry(1, 30, 14)
    const position = sphere.attributes.position
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      const rib = 1 - 0.08 * (0.5 - 0.5 * Math.cos(lobes * Math.atan2(z, x)))
      const pole = 1 - 0.25 * Math.abs(y) ** 6
      position.setXYZ(i, x * rib, y * 0.72 * pole, z * rib)
    }
    sphere.computeVertexNormals()
    return sphere
  })
}

export function pumpkin(parent: THREE.Object3D, x: number, y: number, z: number, r: number, color: number, lobes = 10) {
  const body = part(parent, pumpkinShape(lobes), paint(color, 0.6), x, y + r * 0.7, z)
  body.scale.setScalar(r)
  const stem = part(parent, cylinder(r * 0.07, r * 0.12, r * 0.35, 6), paint(0x6a7a3a, 0.8), x, y + r * 1.5, z)
  stem.rotation.set(0.2, 0, 0.25)
  return body
}

function pumpkinStack() {
  const group = new THREE.Group()
  const hay = paint(0xd9b45a, 1)
  part(group, rounded(0.66, 0.24, 0.42, 0.05), hay, 0, 0.12, -0.02)
  for (const x of [-0.18, 0.18]) part(group, rounded(0.02, 0.245, 0.425, 0.005), paint(0x9a7a3a, 0.9), x, 0.12, -0.02, false)
  const random = rng(29)
  for (let i = 0; i < 14; i++) {
    const straw = part(group, bar(0.006, 0.006, 0.09), paint(0xe8c870, 0.9), random() * 0.6 - 0.3, 0.02 + random() * 0.22, 0.2, false)
    straw.rotation.set(random() - 0.5, random() * 3, random() - 0.5)
  }
  pumpkin(group, -0.04, 0.24, -0.02, 0.24, 0xe0782a)
  pumpkin(group, -0.06, 0.55, -0.01, 0.15, 0xf0a443, 8).rotation.y = 0.4
  pumpkin(group, 0.24, 0.24, 0.06, 0.1, 0xefe6d2, 9)
  pumpkin(group, 0.28, 0, 0.3, 0.09, 0x3f5a3a, 7)
  pumpkin(group, -0.3, 0, 0.27, 0.11, 0xd86a22, 10)
  const vine = paint(0x5c6b35, 0.8)
  tube(group, 'pumpkin-tendril', [v(-0.2, 0.25, 0.12), v(-0.26, 0.2, 0.2), v(-0.22, 0.14, 0.25), v(-0.28, 0.08, 0.24), v(-0.25, 0.03, 0.18)], 0.006, vine)
  for (const [x, z, turn] of [[-0.36, 0.12, 0.4], [0.1, 0.3, 2.1], [0.36, 0.18, 4]]) {
    const leaf = part(group, blob(), paint(LEAVES[0], 0.75), x, 0.015, z, false)
    leaf.scale.set(0.09, 0.008, 0.07)
    leaf.rotation.y = turn
  }
  return bake(group)
}

const AUTUMN = [0xd9472e, 0xe9a23b, 0xc8662e, 0xf0c04a, 0xa8452a, 0xb8602a]
// A leaf pointed at both ends, a unit long along z.
const leafShape = () =>
  geo('autumn-leaf', () => {
    const sphere = new THREE.SphereGeometry(1, 6, 4)
    const position = sphere.attributes.position
    for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) * (1 - position.getZ(i) ** 2))
    sphere.computeVertexNormals()
    return sphere
  })

function leafPile() {
  const group = new THREE.Group()
  const random = rng(43)
  const mound = part(group, lumpy(), paint(0xa8562a, 1), 0, 0, 0)
  mound.scale.set(0.42, 0.15, 0.38)
  const scatter = (x: number, y: number, z: number, tilt: number) => {
    const leaf = part(group, leafShape(), paint(AUTUMN[Math.floor(random() * AUTUMN.length)], 0.8), x, y, z, false)
    leaf.scale.set(0.03 + random() * 0.012, 0.006, 0.055 + random() * 0.02)
    leaf.rotation.set(tilt * (random() - 0.5), random() * Math.PI * 2, tilt * (random() - 0.5))
    moving(leaf, MOVE.scatter)
  }
  for (let i = 0; i < 140; i++) {
    const a = random() * Math.PI * 2
    const r = Math.sqrt(random())
    scatter(Math.cos(a) * r * 0.4, 0.15 * Math.sqrt(Math.max(0, 1 - r * r)) + 0.008, Math.sin(a) * r * 0.36, 1.4)
  }
  for (let i = 0; i < 14; i++) {
    const a = random() * Math.PI * 2
    const r = 0.41 + random() * 0.04
    scatter(Math.cos(a) * r, 0.008, Math.sin(a) * r * 0.9, 0.3)
  }
  return bake(group)
}

// A pan wider at the top than the bottom, with flat sides.
const trayShape = (top: number, bottom: number, h: number) =>
  geo(`tray-${top}-${bottom}-${h}`, () => {
    const pan = new THREE.CylinderGeometry(top, bottom, h, 4).rotateY(Math.PI / 4).toNonIndexed()
    pan.computeVertexNormals()
    return pan
  })

function wheelbarrow() {
  const group = new THREE.Group()
  const metal = paint(0xb8453a, 0.5)
  const wood = paint(0x9b6b43, 0.8)
  const iron = paint(0x34383d, 0.5)
  part(group, trayShape(0.32, 0.22, 0.2), metal, 0.02, 0.37, 0).scale.set(1.05, 1, 0.78)
  part(group, trayShape(0.3, 0.3, 0.012), paint(0xd9b45a, 1), 0.02, 0.465, 0, false).scale.set(1.05, 1, 0.78)
  part(group, geo('barrow-tyre', () => new THREE.TorusGeometry(0.115, 0.03, 8, 24)), paint(0x2c2c2e, 0.9), -0.35, 0.145, 0)
  part(group, cylinder(0.035, 0.035, 0.08, 12), iron, -0.35, 0.145, 0).rotation.x = Math.PI / 2
  for (let k = 0; k < 6; k++) part(group, bar(0.01, 0.2, 0.01), iron, -0.35, 0.145, 0).rotation.z = (k / 6) * Math.PI
  for (const side of [-1, 1]) {
    beam(group, v(-0.35, 0.145, side * 0.05), v(-0.2, 0.3, side * 0.14), 0.025, iron)
    beam(group, v(-0.24, 0.3, side * 0.14), v(0.4, 0.47, side * 0.2), 0.035, wood)
    part(group, cylinder(0.024, 0.024, 0.09, 8), paint(0x3a2a1e, 0.8), 0.43, 0.478, side * 0.2).rotation.z = Math.PI / 2 - 0.25
    beam(group, v(0.2, 0.4, side * 0.17), v(0.24, 0, side * 0.18), 0.022, iron)
  }
  pumpkin(group, -0.06, 0.44, 0.04, 0.1, 0xe0782a)
  pumpkin(group, 0.12, 0.44, -0.05, 0.085, 0xf0a443, 8)
  for (const [x, z] of [[0.15, 0.08], [0.1, 0.12], [-0.12, -0.08], [0.19, 0.03], [-0.17, 0.0]]) part(group, bead(0.04), paint(0xb8302a, 0.45), x, 0.5, z * 0.8)
  for (const [x, z, turn] of [[-0.04, -0.09, 0.3], [0.04, 0.1, -0.5]]) {
    const squash = part(group, smooth('squash', 1), paint(0xe8c14a, 0.5), x, 0.5, z)
    squash.scale.set(0.1, 0.045, 0.045)
    squash.rotation.y = turn
  }
  const random = rng(3)
  const sheaf = new THREE.Group()
  sheaf.position.set(-0.17, 0.4, 0.02)
  sheaf.rotation.z = 0.45
  group.add(sheaf)
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2
    const r = 0.012 + random() * 0.02
    const stalk = part(sheaf, cylinder(0.004, 0.004, 0.36, 4), paint(0xd9b45a, 0.9), Math.cos(a) * r, 0.18, Math.sin(a) * r, false)
    stalk.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12)
    const ear = part(sheaf, geo('wheat-ear', () => new THREE.CapsuleGeometry(0.012, 0.05, 3, 6)), paint(0xc9a04a, 0.9), Math.cos(a) * r * 2.2, 0.38, Math.sin(a) * r * 2.2, false)
    ear.rotation.set(Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2)
  }
  part(sheaf, cylinder(0.03, 0.03, 0.02, 10), paint(0xb8453a, 0.7), 0, 0.12, 0, false)
  return bake(group)
}

// A cone of needles: its rim pushed in and out so the tier reads as boughs, not a smooth cone.
function tier(r: number, h: number) {
  return geo(`evergreen-${r}-${h}`, () => {
    const cone = new THREE.ConeGeometry(r, h, 18, 3).toNonIndexed()
    const position = cone.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i)
      const z = position.getZ(i)
      const y = position.getY(i)
      const a = Math.atan2(z, x)
      const rim = 1 + 0.13 * Math.sin(a * 9) * (0.5 - y / h)
      position.setXYZ(i, x * rim, y - (y < -h / 2 + 0.001 ? 0 : 0.04 * Math.abs(Math.sin(a * 9)) * (0.5 - y / h)), z * rim)
    }
    cone.computeVertexNormals()
    return cone
  })
}

function frostedEvergreen() {
  const group = new THREE.Group()
  const clay = paint(0xb8613f, 0.85)
  part(group, lathe('evergreen-pot', [[0.001, 0], [0.13, 0], [0.16, 0.2], [0.185, 0.21], [0.19, 0.27], [0.165, 0.27], [0.165, 0.25], [0.001, 0.25]], 28), clay)
  part(group, cylinder(0.162, 0.162, 0.015, 24), paint(SOIL, 1), 0, 0.255, 0, false)
  part(group, cylinder(0.162, 0.157, 0.035, 24), paint(0xa8453a, 0.6), 0, 0.15, 0, false)
  part(group, cylinder(0.035, 0.045, 0.16, 8), paint(0x5e4632, 0.9), 0, 0.32, 0)
  const tiers: [number, number, number][] = [[0.36, 0.42, 0.55], [0.29, 0.36, 0.78], [0.21, 0.3, 0.98], [0.13, 0.24, 1.16]]
  const greens = [0x2f5a3a, 0x356542, 0x2c5236, 0x3a6b46]
  tiers.forEach(([r, h, y], k) => {
    part(group, tier(r, h), paint(greens[k], 0.85), 0, y, 0)
    const frost = part(group, tier(r * 0.6, h * 0.6), paint(SNOW, 0.6), 0, y + h * 0.2 + 0.012, 0)
    frost.scale.set(1.04, 1, 1.04)
  })
  const random = rng(19)
  tiers.forEach(([r, h, y], k) => {
    const count = 9 - k * 2
    for (let i = 0; i < count; i++) {
      const a = ((i + random() * 0.4) / count) * Math.PI * 2 + k
      const reach = r * (0.86 + random() * 0.1)
      part(group, bead(0.016), GLASS, Math.cos(a) * reach, y - h / 2 + 0.05 + random() * 0.03, Math.sin(a) * reach, false)
    }
  })
  const cone = geo('pinecone', () => new THREE.CapsuleGeometry(0.018, 0.03, 3, 7))
  for (let i = 0; i < 6; i++) {
    const a = random() * Math.PI * 2
    const [r, h, y] = tiers[i % 3]
    part(group, cone, paint(0x7a5232, 0.9), Math.cos(a) * r * 0.75, y - h / 2 + 0.03, Math.sin(a) * r * 0.75, false)
  }
  return bake(group)
}

export function flame(parent: THREE.Object3D, x: number, y: number, z: number, h: number, color: number, lean: number) {
  const shape = lathe('flame', [[0.001, 0], [0.045, 0.03], [0.05, 0.08], [0.032, 0.15], [0.012, 0.21], [0.001, 0.24]], 10)
  const mesh = part(parent, shape, ember(color), x, y, z, false)
  mesh.scale.set(h * 0.55, h, h * 0.55)
  mesh.rotation.z = lean
  moving(mesh, MOVE.flame)
}

function brazier() {
  const group = new THREE.Group()
  const iron = paint(0x34383d, 0.55)
  part(group, cylinder(0.36, 0.38, 0.03, 28), paint(0xa39a88, 0.95), 0, 0.015, 0)
  const bowl: [number, number][] = [
    [0.001, 0.42], [0.08, 0.42], [0.18, 0.45], [0.25, 0.52], [0.285, 0.6], [0.27, 0.605], [0.24, 0.55], [0.17, 0.48], [0.001, 0.465],
  ]
  part(group, lathe('brazier-bowl', bowl, 32), iron)
  part(group, geo('brazier-rim', () => new THREE.TorusGeometry(0.28, 0.012, 6, 32).rotateX(Math.PI / 2)), iron, 0, 0.602, 0)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.3
    const at = (r: number, y: number) => v(Math.cos(a) * r, y, Math.sin(a) * r)
    tube(group, `brazier-leg-${k}`, [at(0.14, 0.44), at(0.2, 0.3), at(0.26, 0.12), at(0.27, 0.05)], 0.014, iron)
    part(group, bead(0.022), iron, Math.cos(a) * 0.27, 0.05, Math.sin(a) * 0.27)
  }
  part(group, geo('brazier-ring', () => new THREE.TorusGeometry(0.235, 0.008, 5, 28).rotateX(Math.PI / 2)), iron, 0, 0.15, 0)
  const char = paint(0x3a2a1e, 0.95)
  for (const turn of [0.3, 1.9, 3.4]) {
    const log = part(group, cylinder(0.03, 0.034, 0.36, 7), char, 0, 0.53, 0)
    log.rotation.set(0, turn, Math.PI / 2 - 0.12)
  }
  const random = rng(13)
  for (let i = 0; i < 16; i++) {
    const a = random() * Math.PI * 2
    const r = random() * 0.17
    const coal = part(group, blob(), ember(random() < 0.5 ? 0x6a1e10 : 0x8a2e14), Math.cos(a) * r, 0.49, Math.sin(a) * r, false)
    coal.scale.set(0.035, 0.022, 0.03)
  }
  const tongues: [number, number, number, number, number][] = [
    [0, 0, 1.25, 0xff8a2a, 0],
    [0.09, 0.03, 0.85, 0xff7a22, 0.3],
    [-0.09, -0.02, 0.95, 0xff9a32, -0.25],
    [0.03, -0.09, 0.75, 0xff7a22, 0.15],
    [-0.04, 0.09, 0.7, 0xff8a2a, -0.2],
    [0, 0, 0.7, 0xffd36a, 0],
    [0.04, 0.01, 0.45, 0xffe08a, 0.15],
  ]
  for (const [x, z, h, color, lean] of tongues) flame(group, x, 0.52, z, h, color, lean)
  for (const [x, z, turn] of [[0.3, 0.3, 0.6], [0.36, 0.22, 0.75]]) {
    const log = part(group, cylinder(0.04, 0.045, 0.3, 8), paint(0x6b4a32, 0.9), x, 0.045, z)
    log.rotation.set(Math.PI / 2, 0, turn)
  }
  return bake(group, lightPool())
}

function woodpile() {
  const group = new THREE.Group()
  const random = rng(37)
  const post = paint(0x7a5638, 0.85)
  const rows = 4
  const r = 0.058
  for (const x of [-0.42, 0.2]) {
    for (const z of [-0.2, 0.2]) part(group, rounded(0.05, 0.66 - z * 0.3, 0.05, 0.012), post, x, 0.33 - z * 0.15, z)
    part(group, rounded(0.05, 0.05, 0.46, 0.012), post, x, 0.02, 0)
  }
  for (let row = 0; row < rows; row++) {
    const count = row % 2 ? 4 : 5
    for (let k = 0; k < count; k++) {
      const x = -0.4 + r + (row % 2 ? r : 0) + k * r * 2
      const y = 0.05 + r + row * r * 1.75
      const size = r * (0.85 + random() * 0.15)
      const length = 0.4 + random() * 0.03
      const bark = part(group, cylinder(size, size, length, 8), paint([0x6b4a32, 0x5e4230, 0x7a5638][k % 3], 0.95), x, y, 0)
      bark.rotation.set(Math.PI / 2, random(), 0)
      for (const end of [-1, 1]) {
        const grain = part(group, cylinder(size * 0.88, size * 0.88, 0.006, 8), paint(0xdcbb8a, 0.9), x, y, (end * length) / 2, false)
        grain.rotation.x = Math.PI / 2
      }
    }
  }
  const roof = part(group, rounded(0.78, 0.035, 0.58, 0.012), paint(0x5f6b73, 0.7), -0.11, 0.69, 0.02)
  roof.rotation.x = 0.3
  const snow = part(group, rounded(0.7, 0.02, 0.48, 0.01), paint(SNOW, 0.6), -0.11, 0.715, 0.0)
  snow.rotation.x = 0.3
  part(group, cylinder(0.11, 0.12, 0.17, 14), paint(0x7a5638, 0.95), 0.37, 0.085, 0.27)
  part(group, cylinder(0.1, 0.1, 0.006, 14), paint(0xdcbb8a, 0.9), 0.37, 0.172, 0.27, false)
  part(group, cylinder(0.052, 0.052, 0.005, 14), paint(SNOW, 0.6), 0.34, 0.176, 0.24, false)
  beam(group, v(0.39, 0.19, 0.26), v(0.46, 0.42, 0.18), 0.022, paint(0xb08a5a, 0.8))
  const head = part(group, rounded(0.11, 0.05, 0.016, 0.006), paint(0x6e747c, 0.35), 0.39, 0.2, 0.27)
  head.rotation.set(0, 0.6, -0.3)
  for (let i = 0; i < 7; i++) {
    const chip = part(group, bar(0.03, 0.006, 0.015), paint(0xdcbb8a, 0.9), 0.28 + random() * 0.2, 0.004, 0.36 + random() * 0.1, false)
    chip.rotation.y = random() * 3
  }
  return bake(group)
}

const builders: Record<SeasonalKey, () => Baked> = {
  blossom_planter: blossomPlanter,
  birdhouse,
  bulb_basket: bulbBasket,
  deck_chair: deckChair,
  hammock,
  citrus_crate: citrusCrate,
  pumpkin_stack: pumpkinStack,
  leaf_pile: leafPile,
  wheelbarrow,
  frosted_evergreen: frostedEvergreen,
  brazier,
  woodpile,
}
const built = new Map<SeasonalKey, Baked>()

// Built once per page and shared by every placement; nothing here is ever disposed.
export function builtSeasonal(key: SeasonalKey) {
  let found = built.get(key)
  if (!found) {
    found = builders[key]()
    built.set(key, found)
  }
  return found
}

// The authored piece once its model has loaded, otherwise the one built in code.
export const seasonalModel = (key: SeasonalKey) => authoredLiving(key) ?? builtSeasonal(key)
