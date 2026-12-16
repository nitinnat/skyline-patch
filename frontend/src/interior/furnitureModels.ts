import * as THREE from 'three'
import { tinted } from '../farm/farmModels'
import type { Glows } from './registry'
import { pieceParts } from './roomModels'
import { block, type Finishes } from './shell'

// Every indoor piece, drawn from its authored file once that has loaded and otherwise built here in the interior's
// kit: rounded blocks and turned parts in vertex colour on the matte and glossy finishes, lamp shades on the shared
// glow. A piece faces +z with its footprint centred on the origin; a picture or curtains has its back on the wall at
// z = 0, and curtains span a window `span` wide.
type Build = (g: THREE.Group, f: Finishes, glows: Glows, span: number) => void

const OAK = 0xa87b52
const HONEY = 0xc4915a
const WALNUT = 0x6b4a32
const PINE = 0xcda477
const BRASS = 0xb08d57
const IRON = 0x34302e
const CREAM = 0xf0e6d2
const LINEN = 0xd8c9a9
const OATMEAL = 0xd3c2a0
const TERRACOTTA = 0xb3654a
const RUST = 0xa65d43
const MUSTARD = 0xc99f4a
const SAGE = 0x8fa38a
const DUSK = 0x7f93a3
const PLUM = 0x7a5a64
const BOOKS = [0x8c5a46, 0x5f7468, 0xc2a36b, 0x6d6f8a, 0xa8806b, 0x4f5f58, 0xd8c7a0, 0x9b6b4f, 0x7d8b6a]

const hash = (k: number) => Math.abs(Math.sin(k * 127.1 + 3.7) * 43758.5) % 1
const shade = (color: number, by: number) => new THREE.Color(color).multiplyScalar(by).getHex()

type V3 = [number, number, number]

// Small parts the eye reads but whose shadows and edges it never misses: plain boxes, out of the shadow pass.
function fine(g: THREE.Object3D, m: THREE.Material, color: number, [w, h, d]: V3, at: V3) {
  const key = `fur-box-${w.toFixed(3)}-${h.toFixed(3)}-${d.toFixed(3)}`
  return mesh(g, tinted(key, color, () => new THREE.BoxGeometry(w, h, d)), m, at, false)
}

function mesh(g: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material, [x, y, z]: V3, shadow = true) {
  const part = new THREE.Mesh(geometry, m)
  part.position.set(x, y, z)
  part.castShadow = shadow
  part.receiveShadow = true
  g.add(part)
  return part
}

const cylinderOf = (top: number, bottom: number, h: number, segments: number) => () => new THREE.CylinderGeometry(top, bottom, h, segments)

// A round bar standing up, or lying along x or z.
function rod(g: THREE.Object3D, m: THREE.Material, color: number, r: number, length: number, at: V3, axis: 'x' | 'y' | 'z' = 'y', top = r, segments = 12) {
  const part = mesh(g, tinted(`fur-rod-${top}-${r}-${length}-${segments}`, color, cylinderOf(top, r, length, segments)), m, at)
  if (axis === 'x') part.rotation.z = Math.PI / 2
  if (axis === 'z') part.rotation.x = Math.PI / 2
  return part
}

function turned(g: THREE.Object3D, m: THREE.Material, color: number, name: string, profile: [number, number][], at: V3, segments = 24, shadow = true) {
  const geometry = tinted(`fur-${name}`, color, () => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments))
  return mesh(g, geometry, m, at, shadow)
}

function ring(g: THREE.Object3D, m: THREE.Material, color: number, r: number, tube: number, at: V3, radial = 6, tubular = 32, shadow = true) {
  return mesh(g, tinted(`fur-ring-${r}-${tube}-${radial}-${tubular}`, color, () => new THREE.TorusGeometry(r, tube, radial, tubular)), m, at, shadow)
}

function blob(g: THREE.Object3D, m: THREE.Material, color: number, r: number, at: V3, scale: V3 = [1, 1, 1], shadow = false) {
  const part = mesh(g, tinted(`fur-blob-${r}`, color, () => new THREE.SphereGeometry(r, 10, 7)), m, at, shadow)
  part.scale.set(...scale)
  return part
}

// A flat shape facing +z, for what is painted: a picture's hills, a print's leaves.
function painted(g: THREE.Object3D, m: THREE.Material, color: number, name: string, shape: () => THREE.Shape, at: V3) {
  return mesh(g, tinted(`fur-paint-${name}`, color, () => new THREE.ShapeGeometry(shape(), 10)), m, at, false)
}

// A tapered leg leaning out by `lean` toward its corner. Legs leave the shadow to the seat or top above them.
function leg(g: THREE.Object3D, m: THREE.Material, color: number, x: number, z: number, h: number, r: number, lean = 0) {
  const part = rod(g, m, color, r, h, [x, h / 2, z], 'y', r * 0.75, 10)
  part.rotation.set(-Math.sign(z) * lean, 0, Math.sign(x) * lean)
  part.castShadow = false
  return part
}

function cushion(g: THREE.Object3D, f: Finishes, color: number, size: V3, at: V3, round = 0.07) {
  return block(g, f.matte, color, size, at, round)
}

function book(g: THREE.Object3D, f: Finishes, k: number, x: number, y: number, z: number, room: number, deep = 0.22) {
  const thick = 0.035 + hash(k) * 0.035
  const tall = room * (0.68 + hash(k + 11) * 0.27)
  fine(g, f.matte, BOOKS[Math.floor(hash(k + 5) * BOOKS.length)], [thick, tall, deep - hash(k + 2) * 0.04], [x + thick / 2, y + tall / 2, z])
  return thick + 0.004
}

// A row of books from `from` to `to` on a shelf at `y`, with a lean and a small stack lying down here and there.
function books(g: THREE.Object3D, f: Finishes, seed: number, from: number, to: number, y: number, z: number, room: number, deep = 0.22) {
  let x = from
  for (let k = seed; x < to - 0.08; k++) {
    if (hash(k * 3) > 0.9 && x < to - 0.3) {
      for (let s = 0; s < 3; s++) fine(g, f.matte, BOOKS[(k + s) % BOOKS.length], [0.24 - s * 0.02, 0.035, deep - 0.03], [x + 0.13, y + 0.018 + s * 0.036, z])
      x += 0.3
      continue
    }
    x += book(g, f, k, x, y, z, room, deep)
  }
}

function pottedPlant(g: THREE.Object3D, f: Finishes, at: V3, size = 1) {
  const [x, y, z] = at
  turned(g, f.matte, TERRACOTTA, `pot-${size}`, [[0.001, 0], [0.05 * size, 0], [0.065 * size, 0.1 * size], [0.07 * size, 0.11 * size], [0.06 * size, 0.11 * size], [0.001, 0.1 * size]], [x, y, z], 14, false)
  for (let k = 0; k < 6; k++) {
    const a = k * 2.4
    blob(g, f.matte, [0x4d7d3c, 0x5b8a45, 0x3f6b35][k % 3], 0.05 * size, [x + Math.cos(a) * 0.05 * size, y + (0.13 + (k % 3) * 0.04) * size, z + Math.sin(a) * 0.04 * size], [1, 0.7, 1])
  }
}

const plantStand: Build = (g, f) => {
  turned(g, f.matte, HONEY, 'stand-dish', [[0.001, 0.6], [0.17, 0.6], [0.205, 0.615], [0.215, 0.645], [0.2, 0.65], [0.18, 0.632], [0.001, 0.632]], [0, 0, 0], 28)
  turned(g, f.matte, HONEY, 'stand-shelf', [[0.001, 0.25], [0.15, 0.25], [0.158, 0.27], [0.001, 0.27]], [0, 0, 0], 24)
  for (let k = 0; k < 3; k++) {
    const holder = new THREE.Group()
    holder.rotation.y = (k * Math.PI * 2) / 3 + 0.5
    const part = rod(holder, f.matte, HONEY, 0.018, 0.66, [0.17, 0.32, 0], 'y', 0.014, 8)
    part.rotation.z = 0.16
    rod(holder, f.glossy, BRASS, 0.02, 0.03, [0.222, 0.015, 0], 'y', 0.02, 8)
    g.add(holder)
  }
  pottedPlant(g, f, [0, 0.64, 0], 1.15)
}

const sideTable: Build = (g, f) => {
  turned(g, f.matte, OAK, 'side-top', [[0.001, 0.56], [0.24, 0.56], [0.262, 0.572], [0.265, 0.59], [0.25, 0.602], [0.001, 0.602]], [0, 0, 0], 32)
  turned(g, f.matte, OAK, 'side-post', [[0.001, 0.08], [0.06, 0.08], [0.04, 0.16], [0.032, 0.3], [0.05, 0.38], [0.03, 0.46], [0.045, 0.56], [0.001, 0.56]], [0, 0, 0], 16)
  for (let k = 0; k < 3; k++) {
    const holder = new THREE.Group()
    holder.rotation.y = (k * Math.PI * 2) / 3 + 0.3
    block(holder, f.matte, OAK, [0.26, 0.05, 0.05], [0.14, 0.045, 0], 0.02).rotation.z = 0.12
    g.add(holder)
  }
  fine(g, f.matte, 0x5f7468, [0.2, 0.035, 0.15], [-0.05, 0.62, 0.02]).rotation.y = 0.2
  fine(g, f.matte, 0xc2a36b, [0.18, 0.03, 0.13], [-0.04, 0.653, 0.02]).rotation.y = -0.1
  turned(g, f.glossy, CREAM, 'mug', [[0.001, 0], [0.038, 0], [0.042, 0.09], [0.036, 0.09], [0.034, 0.012], [0.001, 0.012]], [0.12, 0.602, 0.06], 16, false)
  ring(g, f.glossy, CREAM, 0.022, 0.006, [0.165, 0.648, 0.06], 4, 10, false).rotation.y = 0
}

const landscape: Build = (g, f) => {
  const y = 1.72
  for (const [w, h, x, dy] of [[0.8, 0.06, 0, 0.29], [0.8, 0.06, 0, -0.29], [0.06, 0.64, -0.37, 0], [0.06, 0.64, 0.37, 0]] as const)
    block(g, f.matte, WALNUT, [w, h, 0.045], [x, y + dy, 0.024], 0.012)
  block(g, f.matte, CREAM, [0.7, 0.54, 0.02], [0, y, 0.016], 0.003)
  const rect = (w: number, h: number) => () => new THREE.Shape().moveTo(-w / 2, -h / 2).lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2).lineTo(-w / 2, h / 2).closePath()
  painted(g, f.matte, 0xbfd6dd, 'sky', rect(0.54, 0.38), [0, y, 0.027])
  painted(g, f.matte, 0xf3dcb0, 'glow', rect(0.54, 0.12), [0, y - 0.04, 0.028])
  const sun = () => new THREE.Shape().absarc(0, 0, 0.04, 0, Math.PI * 2, false)
  painted(g, f.matte, 0xf6c66b, 'sun', sun, [0.13, y + 0.06, 0.029])
  const hills = (seed: number, top: number) => () => {
    const shape = new THREE.Shape().moveTo(-0.27, -0.19)
    for (let i = 0; i <= 24; i++) {
      const u = -0.27 + (i / 24) * 0.54
      shape.lineTo(u, top + 0.035 * Math.sin(u * 11 + seed) + 0.02 * Math.sin(u * 23 + seed * 2))
    }
    return shape.lineTo(0.27, -0.19).closePath()
  }
  painted(g, f.matte, 0x8aa6a0, 'far-hills', hills(1, -0.01), [0, y, 0.03])
  painted(g, f.matte, 0x7d9a5a, 'near-hills', hills(4, -0.07), [0, y, 0.031])
  painted(g, f.matte, 0xc9a85a, 'field', hills(7, -0.13), [0, y, 0.032])
  const tree = () => new THREE.Shape().absellipse(0, 0, 0.03, 0.045, 0, Math.PI * 2, false)
  painted(g, f.matte, 0x4f6b3a, 'tree', tree, [-0.15, y - 0.06, 0.033])
}

const braidedRug: Build = (g, f) => {
  const colors = [RUST, CREAM, SAGE, MUSTARD, CREAM, DUSK, RUST, OATMEAL, SAGE, CREAM, MUSTARD, RUST]
  turned(g, f.matte, CREAM, 'rug-heart', [[0.001, 0.058], [0.07, 0.058], [0.07, 0.064], [0.001, 0.066]], [0, 0, 0], 24, false)
  colors.forEach((color, k) => {
    const part = ring(g, f.matte, color, 0.1 + k * 0.068, 0.036, [0, 0.062, 0], 4, 40, false)
    part.rotation.x = Math.PI / 2
    part.scale.z = 0.35
  })
}

// A knitted throw folded over a rolled arm, its edge hanging down the outside with a fringe.
function throwOver(g: THREE.Object3D, f: Finishes, color: number, x: number, top: number, deep: number) {
  const out = Math.sign(x)
  block(g, f.matte, color, [0.2, 0.03, deep], [x, top, 0.03], 0.014)
  block(g, f.matte, color, [0.03, 0.3, deep], [x + out * 0.105, top - 0.15, 0.03], 0.014)
  for (let k = 0; k < 6; k++) fine(g, f.matte, shade(color, 0.82), [0.014, 0.05, 0.012], [x + out * 0.107, top - 0.32, 0.03 - deep / 2 + 0.04 + (k * (deep - 0.08)) / 5])
}

const armchair: Build = (g, f) => {
  for (const x of [-0.33, 0.33]) for (const z of [-0.28, 0.3]) leg(g, f.matte, WALNUT, x, z, 0.14, 0.028, 0.08)
  cushion(g, f, TERRACOTTA, [0.84, 0.24, 0.8], [0, 0.26, 0], 0.06)
  cushion(g, f, shade(TERRACOTTA, 1.06), [0.56, 0.14, 0.62], [0, 0.45, 0.07], 0.06)
  cushion(g, f, TERRACOTTA, [0.74, 0.62, 0.2], [0, 0.68, -0.3], 0.08).rotation.x = -0.12
  for (const x of [-0.355, 0.355]) {
    cushion(g, f, TERRACOTTA, [0.14, 0.34, 0.78], [x, 0.46, 0.01], 0.05)
    rod(g, f.matte, TERRACOTTA, 0.085, 0.78, [x * 1.03, 0.62, 0.01], 'z', 0.085, 16)
  }
  cushion(g, f, CREAM, [0.36, 0.32, 0.12], [0.06, 0.68, -0.15], 0.06).rotation.set(-0.15, 0, 0.14)
  throwOver(g, f, MUSTARD, -0.355, 0.705, 0.46)
}

const floorLamp: Build = (g, f, glows) => {
  turned(g, f.glossy, IRON, 'lamp-foot', [[0.001, 0], [0.16, 0], [0.165, 0.02], [0.12, 0.05], [0.03, 0.065], [0.001, 0.065]], [0, 0, 0], 28)
  rod(g, f.glossy, BRASS, 0.016, 1.42, [0, 0.77, 0], 'y', 0.016, 10)
  turned(g, f.glossy, BRASS, 'lamp-knuckle', [[0.001, 0], [0.025, 0], [0.03, 0.03], [0.025, 0.06], [0.001, 0.06]], [0, 0.8, 0], 12)
  turned(g, f.glossy, BRASS, 'lamp-harp', [[0.001, 0], [0.03, 0], [0.034, 0.05], [0.012, 0.09], [0.001, 0.09]], [0, 1.44, 0], 12)
  const lampShade = new THREE.Mesh(tinted('fur-lamp-shade', 0xffffff, () => new THREE.CylinderGeometry(0.16, 0.24, 0.32, 28, 1, true)), glows.shade)
  lampShade.position.set(0, 1.6, 0)
  g.add(lampShade)
  turned(g, f.glossy, BRASS, 'lamp-finial', [[0.001, 0], [0.018, 0.01], [0.022, 0.03], [0.001, 0.05]], [0, 1.78, 0], 10)
}

const diningChair: Build = (g, f) => {
  for (const x of [-0.19, 0.19]) for (const z of [-0.17, 0.18]) leg(g, f.matte, HONEY, x, z, 0.46, 0.022, 0.05)
  for (const x of [-0.2, 0.2]) rod(g, f.matte, HONEY, 0.012, 0.36, [x, 0.17, 0], 'z', 0.012, 8)
  rod(g, f.matte, HONEY, 0.012, 0.38, [0, 0.13, 0.01], 'x', 0.012, 8)
  block(g, f.matte, HONEY, [0.46, 0.05, 0.44], [0, 0.47, 0], 0.02)
  cushion(g, f, OATMEAL, [0.4, 0.045, 0.38], [0, 0.515, 0.02], 0.02)
  for (const x of [-0.2, 0.2]) rod(g, f.matte, HONEY, 0.022, 0.56, [x, 0.76, -0.2], 'y', 0.018, 10).rotation.x = -0.08
  block(g, f.matte, HONEY, [0.48, 0.09, 0.035], [0, 1.0, -0.225], 0.016).rotation.x = -0.08
  for (const x of [-0.1, 0, 0.1]) rod(g, f.matte, HONEY, 0.011, 0.44, [x, 0.75, -0.205], 'y', 0.009, 8).rotation.x = -0.08
}

// Gathered drapes either side of a window, pulled back to a tie at sill height, on a rod with round finials. The folds
// cast no shadow: the window light falls past them, and there are many.
function drapes(g: THREE.Group, f: Finishes, span: number, color: number, heavy: boolean) {
  const rodY = 2.66
  rod(g, f.glossy, BRASS, 0.018, span + 0.8, [0, rodY, 0.13], 'x', 0.018, 10)
  for (const x of [-(span / 2 + 0.43), span / 2 + 0.43]) blob(g, f.glossy, BRASS, 0.035, [x, rodY, 0.13], [1, 1, 1], true)
  const foot = heavy ? 0.02 : 0.1
  const tie = 1.18
  for (const side of [-1, 1]) {
    const edge = side * (span / 2 + 0.02)
    for (let k = 0; k < 5; k++) {
      const out = edge + side * (k * 0.08 - 0.12)
      const tone = k % 2 ? shade(color, 0.9) : color
      const lean = side * (0.16 - k * 0.035)
      const upper = block(g, f.matte, tone, [0.13, rodY - tie - 0.04, 0.05], [out + side * 0.06, (rodY + tie) / 2 - 0.02, 0.11 + (k % 2) * 0.03], 0.03)
      upper.rotation.z = lean * 0.35
      upper.castShadow = false
      const lower = block(g, f.matte, tone, [0.14, tie - foot, 0.05], [out + side * (0.11 + k * 0.012), (tie + foot) / 2, 0.11 + ((k + 1) % 2) * 0.03], 0.03)
      lower.rotation.z = -lean * 0.25
      lower.castShadow = false
    }
    const knot = edge + side * 0.1
    block(g, f.matte, heavy ? BRASS : shade(color, 0.8), [0.34, 0.06, 0.12], [knot, tie, 0.135], 0.025)
  }
  if (heavy) {
    block(g, f.matte, color, [span + 0.9, 0.3, 0.12], [0, rodY + 0.04, 0.17], 0.04)
    block(g, f.glossy, BRASS, [span + 0.92, 0.025, 0.125], [0, rodY - 0.1, 0.175], 0.008)
    for (let k = 0; k < 9; k++) fine(g, f.matte, shade(color, 0.86), [0.02, 0.26, 0.01], [-(span + 0.7) / 2 + (k * (span + 0.7)) / 8, rodY + 0.04, 0.233])
  }
}

const linenCurtains: Build = (g, f, _glows, span) => drapes(g, f, span, 0xe4d7bd, false)
const velvetCurtains: Build = (g, f, _glows, span) => drapes(g, f, span, 0x3e5a47, true)

const bookshelf: Build = (g, f) => {
  const depth = 0.36
  const z = -0.3
  for (const x of [-0.86, 0.86]) block(g, f.matte, WALNUT, [0.045, 1.96, depth], [x, 0.98, z], 0.012)
  block(g, f.matte, WALNUT, [1.8, 0.05, depth + 0.03], [0, 1.975, z + 0.01], 0.015)
  block(g, f.matte, WALNUT, [1.68, 0.09, depth - 0.02], [0, 0.05, z + 0.01], 0.01)
  block(g, f.matte, shade(WALNUT, 0.72), [1.68, 1.88, 0.02], [0, 0.98, z - depth / 2 + 0.015], 0.004)
  const shelves = [0.1, 0.56, 1.02, 1.48]
  for (const y of shelves.slice(1)) block(g, f.matte, WALNUT, [1.68, 0.035, depth - 0.02], [0, y, z], 0.008)
  shelves.forEach((y, k) => {
    const top = (shelves[k + 1] ?? 1.95) - 0.02
    const base = y + 0.018
    if (k === 1) {
      books(g, f, k * 17, -0.82, 0.25, base, z, top - base)
      pottedPlant(g, f, [0.5, base, z + 0.02], 1.1)
    } else if (k === 2) {
      turned(g, f.glossy, 0x9fb3a3, 'shelf-jar', [[0.001, 0], [0.06, 0], [0.075, 0.06], [0.07, 0.16], [0.04, 0.2], [0.042, 0.22], [0.001, 0.22]], [-0.6, base, z], 16, false)
      books(g, f, k * 17, -0.45, 0.82, base, z, top - base)
    } else books(g, f, k * 17, -0.82, 0.82, base, z, top - base)
  })
}

function teapot(g: THREE.Object3D, f: Finishes, at: V3, color: number) {
  const [x, y, z] = at
  turned(g, f.glossy, color, 'teapot', [[0.001, 0], [0.05, 0], [0.075, 0.03], [0.08, 0.07], [0.065, 0.11], [0.03, 0.125], [0.001, 0.13]], [x, y, z], 18, false)
  rod(g, f.glossy, color, 0.012, 0.09, [x + 0.09, y + 0.07, z], 'y', 0.008, 8).rotation.z = -0.8
  ring(g, f.glossy, color, 0.035, 0.009, [x - 0.08, y + 0.07, z], 4, 12, false)
  blob(g, f.glossy, color, 0.014, [x, y + 0.135, z])
}

const coffeeTable: Build = (g, f) => {
  block(g, f.matte, OAK, [1.32, 0.05, 0.64], [0, 0.44, 0], 0.025)
  block(g, f.matte, shade(OAK, 0.9), [1.2, 0.07, 0.54], [0, 0.385, 0], 0.01)
  for (const x of [-0.58, 0.58]) for (const z of [-0.25, 0.25]) block(g, f.matte, OAK, [0.055, 0.42, 0.055], [x, 0.21, z], 0.012)
  block(g, f.matte, OAK, [1.18, 0.03, 0.5], [0, 0.11, 0], 0.01)
  block(g, f.matte, 0xc8ad7c, [0.36, 0.16, 0.28], [-0.32, 0.205, 0.02], 0.03)
  for (let k = 0; k < 3; k++) fine(g, f.matte, shade(0xc8ad7c, 0.82), [0.365, 0.012, 0.285], [-0.32, 0.15 + k * 0.045, 0.02])
  for (let k = 0; k < 2; k++) fine(g, f.matte, [0xd8c7a0, 0x6d6f8a][k], [0.3, 0.012, 0.22], [0.3, 0.132 + k * 0.013, 0]).rotation.y = k * 0.25
  block(g, f.matte, WALNUT, [0.44, 0.02, 0.3], [0.22, 0.475, 0], 0.008)
  for (const x of [-0.21, 0.21]) fine(g, f.matte, WALNUT, [0.02, 0.03, 0.3], [0.22 + x, 0.49, 0])
  teapot(g, f, [0.16, 0.485, 0.0], 0xdfe6e3)
  for (const dx of [0.08, 0.15]) turned(g, f.glossy, 0xdfe6e3, 'teacup', [[0.001, 0], [0.025, 0], [0.033, 0.045], [0.029, 0.045], [0.021, 0.006], [0.001, 0.006]], [0.22 + dx, 0.485, 0.08 - dx * 0.6], 14, false)
  fine(g, f.matte, 0x8c5a46, [0.22, 0.04, 0.16], [-0.36, 0.485, 0.05]).rotation.y = -0.25
}

function jug(g: THREE.Object3D, f: Finishes, at: V3, color: number, blooms: number[]) {
  const [x, y, z] = at
  turned(g, f.glossy, color, 'jug', [[0.001, 0], [0.05, 0], [0.065, 0.05], [0.06, 0.12], [0.04, 0.17], [0.045, 0.19], [0.001, 0.185]], [x, y, z], 18, false)
  blooms.forEach((bloom, k) => {
    const a = k * 2.1
    const lean = 0.2 + (k % 3) * 0.12
    const stem = rod(g, f.matte, 0x5b7a3c, 0.005, 0.24, [x + Math.cos(a) * 0.03, y + 0.27, z + Math.sin(a) * 0.03], 'y', 0.005, 5)
    stem.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean)
    blob(g, f.matte, bloom, 0.032, [x + Math.cos(a) * (0.03 + 0.12 * lean), y + 0.38 - lean * 0.04, z + Math.sin(a) * (0.03 + 0.12 * lean)], [1, 0.75, 1])
  })
  for (let k = 0; k < 4; k++) blob(g, f.matte, 0x4d7d3c, 0.03, [x + Math.cos(k * 1.6) * 0.06, y + 0.22, z + Math.sin(k * 1.6) * 0.06], [1.2, 0.5, 0.7])
}

const diningTable: Build = (g, f) => {
  for (let k = 0; k < 3; k++) block(g, f.matte, [PINE, shade(PINE, 0.94), shade(PINE, 1.04)][k], [1.78, 0.055, 0.285], [0, 0.775, -0.29 + k * 0.29], 0.012)
  for (const z of [-0.36, 0.36]) block(g, f.matte, shade(PINE, 0.88), [1.5, 0.11, 0.035], [0, 0.69, z], 0.008)
  for (const x of [-0.76, 0.76]) block(g, f.matte, shade(PINE, 0.88), [0.035, 0.11, 0.66], [x, 0.69, 0], 0.008)
  const profile: [number, number][] = [[0.001, 0], [0.032, 0], [0.026, 0.06], [0.03, 0.12], [0.045, 0.2], [0.026, 0.3], [0.032, 0.42], [0.04, 0.5], [0.036, 0.62], [0.04, 0.75], [0.001, 0.75]]
  for (const x of [-0.78, 0.78]) for (const z of [-0.36, 0.36]) turned(g, f.matte, shade(PINE, 0.9), 'table-leg', profile, [x, 0, z], 12, false)
  fine(g, f.matte, SAGE, [1.4, 0.006, 0.3], [0, 0.806, 0])
  for (const x of [-0.7, 0.7]) for (let k = 0; k < 6; k++) fine(g, f.matte, shade(SAGE, 0.85), [0.008, 0.004, 0.3], [x + (k - 2.5) * 0.012, 0.81, 0])
  jug(g, f, [0, 0.805, 0], 0xe8e1d0, [0xf1d26a, 0xf5f0e4, 0xe6a07a, 0xf1d26a, 0xf5f0e4])
}

const roundMirror: Build = (g, f) => {
  const y = 1.66
  ring(g, f.matte, HONEY, 0.27, 0.035, [0, y, 0.045], 8, 40)
  mesh(g, tinted('fur-mirror-glass', 0xcdd8db, cylinderOf(0.255, 0.255, 0.012, 36)), f.glossy, [0, y, 0.04]).rotation.x = Math.PI / 2
  mesh(g, tinted('fur-mirror-sheen', 0xe9f0f0, () => new THREE.CircleGeometry(0.09, 16)), f.glossy, [-0.08, y + 0.08, 0.047], false).scale.set(1.4, 0.5, 1)
  for (const side of [-1, 1]) block(g, f.matte, 0x6e4b33, [0.03, 0.36, 0.008], [side * 0.08, y + 0.42, 0.02], 0.004).rotation.z = side * 0.42
  rod(g, f.glossy, BRASS, 0.016, 0.05, [0, y + 0.58, 0.025], 'z', 0.016, 10)
}

const sofa: Build = (g, f) => {
  for (const x of [-0.84, 0.84]) for (const z of [-0.33, 0.32]) leg(g, f.matte, WALNUT, x, z, 0.13, 0.03, 0.08)
  cushion(g, f, OATMEAL, [1.88, 0.26, 0.86], [0, 0.26, 0], 0.06)
  cushion(g, f, OATMEAL, [1.88, 0.52, 0.2], [0, 0.6, -0.34], 0.07)
  for (const x of [-0.4, 0.4]) {
    cushion(g, f, shade(OATMEAL, 1.04), [0.79, 0.16, 0.64], [x, 0.47, 0.08], 0.07)
    cushion(g, f, shade(OATMEAL, 1.04), [0.8, 0.46, 0.2], [x, 0.76, -0.22], 0.08).rotation.x = -0.16
  }
  for (const x of [-0.865, 0.865]) {
    cushion(g, f, OATMEAL, [0.16, 0.36, 0.84], [x, 0.47, 0.01], 0.05)
    rod(g, f.matte, OATMEAL, 0.092, 0.84, [x * 1.01, 0.64, 0.01], 'z', 0.092, 18)
  }
  cushion(g, f, RUST, [0.38, 0.34, 0.12], [-0.6, 0.76, -0.08], 0.07).rotation.set(-0.2, 0.2, 0.12)
  cushion(g, f, MUSTARD, [0.34, 0.3, 0.11], [0.62, 0.74, -0.08], 0.07).rotation.set(-0.2, -0.25, -0.1)
  throwOver(g, f, SAGE, 0.865, 0.732, 0.5)
}

const kitchenDresser: Build = (g, f) => {
  const paint = 0xe7dcc6
  const z = -0.22
  block(g, f.matte, shade(paint, 0.82), [1.6, 0.1, 0.46], [0, 0.05, z + 0.01], 0.01)
  block(g, f.matte, paint, [1.62, 0.78, 0.48], [0, 0.49, z], 0.02)
  for (const x of [-0.4, 0.4]) {
    fine(g, f.matte, shade(paint, 1.03), [0.74, 0.16, 0.02], [x, 0.78, z + 0.245])
    blob(g, f.glossy, BRASS, 0.018, [x, 0.78, z + 0.26], [1, 1, 1])
    fine(g, f.matte, shade(paint, 1.03), [0.74, 0.5, 0.02], [x, 0.38, z + 0.245])
    fine(g, f.matte, shade(paint, 0.94), [0.6, 0.38, 0.012], [x, 0.38, z + 0.258])
    blob(g, f.glossy, BRASS, 0.016, [x + (x < 0 ? 0.3 : -0.3), 0.46, z + 0.265])
  }
  block(g, f.matte, OAK, [1.7, 0.05, 0.52], [0, 0.905, z + 0.01], 0.015)
  const back = z - 0.12
  for (const x of [-0.79, 0.79]) block(g, f.matte, paint, [0.045, 1.04, 0.24], [x, 1.45, back + 0.04], 0.01)
  block(g, f.matte, 0x9fb3b0, [1.54, 1.02, 0.02], [0, 1.45, back - 0.07], 0.004)
  for (let k = 0; k < 11; k++) fine(g, f.matte, shade(0x9fb3b0, 0.9), [0.006, 1.0, 0.004], [-0.7 + k * 0.14, 1.45, back - 0.058])
  block(g, f.matte, paint, [1.72, 0.07, 0.3], [0, 1.99, back + 0.04], 0.015)
  block(g, f.matte, paint, [1.66, 0.05, 0.26], [0, 1.93, back + 0.03], 0.01)
  for (const y of [1.3, 1.65]) {
    block(g, f.matte, paint, [1.54, 0.03, 0.22], [0, y, back + 0.03], 0.008)
    fine(g, f.matte, paint, [1.54, 0.02, 0.012], [0, y + 0.07, back + 0.13])
    for (let k = 0; k < 6; k++) {
      const plate = mesh(g, tinted('fur-plate', k % 2 ? 0xf3eee3 : 0xdfe6e8, cylinderOf(0.1, 0.1, 0.012, 18)), f.glossy, [-0.63 + k * 0.25, y + 0.115, back - 0.03], false)
      plate.rotation.x = Math.PI / 2 - 0.22
      mesh(g, tinted('fur-plate-rim', 0x6f8fa8, () => new THREE.TorusGeometry(0.09, 0.006, 3, 18)), f.glossy, [-0.63 + k * 0.25, y + 0.115, back - 0.022], false).rotation.x = -0.22
    }
  }
  for (let k = 0; k < 5; k++) {
    rod(g, f.glossy, BRASS, 0.004, 0.04, [-0.56 + k * 0.28, 1.25, back + 0.1], 'y', 0.004, 4)
    turned(g, f.glossy, [0xe9e1cf, 0xc9a77a, 0x8fa38a][k % 3], 'cup', [[0.001, 0], [0.028, 0], [0.034, 0.07], [0.03, 0.07], [0.024, 0.008], [0.001, 0.008]], [-0.56 + k * 0.28, 1.15, back + 0.1], 12, false)
  }
  turned(g, f.glossy, 0xc9a77a, 'crock', [[0.001, 0], [0.07, 0], [0.085, 0.08], [0.08, 0.18], [0.06, 0.2], [0.001, 0.2]], [-0.55, 0.93, z + 0.05], 16, false)
  turned(g, f.glossy, CREAM, 'crock-small', [[0.001, 0], [0.05, 0], [0.06, 0.06], [0.055, 0.13], [0.04, 0.14], [0.001, 0.14]], [-0.38, 0.93, z + 0.06], 16, false)
  fine(g, f.matte, 0x9a6a46, [0.32, 0.025, 0.2], [0.45, 0.94, z + 0.02])
}

const stripedRunner: Build = (g, f) => {
  fine(g, f.matte, 0xe8dcc4, [1.78, 0.014, 0.66], [0, 0.058, 0])
  const stripes: [number, number, number][] = [[-0.74, 0.07, RUST], [-0.6, 0.03, MUSTARD], [-0.5, 0.05, 0x4f5f58], [-0.2, 0.12, SAGE], [0.2, 0.12, SAGE], [0.5, 0.05, 0x4f5f58], [0.6, 0.03, MUSTARD], [0.74, 0.07, RUST]]
  for (const [x, w, color] of stripes) fine(g, f.matte, color, [w, 0.016, 0.66], [x, 0.059, 0])
  for (const z of [-0.29, 0.29]) fine(g, f.matte, 0xcdb894, [1.78, 0.017, 0.035], [0, 0.06, z])
  for (const x of [-0.905, 0.905]) for (let k = 0; k < 14; k++) fine(g, f.matte, 0xe8dcc4, [0.04, 0.006, 0.012], [x, 0.054, -0.3 + k * 0.046])
}

const wallClock: Build = (g, f) => {
  const y = 1.9
  const face = (geometry: THREE.BufferGeometry) => geometry.rotateX(Math.PI / 2)
  mesh(g, tinted('fur-clock-case', WALNUT, () => face(new THREE.CylinderGeometry(0.21, 0.21, 0.07, 36))), f.matte, [0, y, 0.035])
  mesh(g, tinted('fur-clock-face', CREAM, () => face(new THREE.CylinderGeometry(0.18, 0.18, 0.01, 36))), f.matte, [0, y, 0.072], false)
  ring(g, f.glossy, BRASS, 0.185, 0.008, [0, y, 0.074], 4, 36, false)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    fine(g, f.matte, 0x3a2c22, [0.012, k % 3 ? 0.025 : 0.04, 0.004], [Math.sin(a) * 0.15, y + Math.cos(a) * 0.15, 0.079]).rotation.z = -a
  }
  fine(g, f.matte, 0x2a2420, [0.014, 0.1, 0.004], [-0.04, y + 0.03, 0.082]).rotation.z = 0.95
  fine(g, f.matte, 0x2a2420, [0.01, 0.14, 0.004], [0.05, y + 0.05, 0.085]).rotation.z = -0.8
  blob(g, f.glossy, BRASS, 0.014, [0, y, 0.088])
}

const blanketChest: Build = (g, f) => {
  for (const x of [-0.38, 0.38]) for (const z of [-0.2, 0.2]) block(g, f.matte, shade(OAK, 0.85), [0.08, 0.07, 0.08], [x, 0.035, z], 0.015)
  block(g, f.matte, OAK, [0.86, 0.42, 0.48], [0, 0.28, 0], 0.015)
  block(g, f.matte, shade(OAK, 0.9), [0.9, 0.06, 0.52], [0, 0.52, 0], 0.02)
  for (const x of [-0.25, 0.25]) fine(g, f.matte, shade(OAK, 0.93), [0.32, 0.26, 0.012], [x, 0.28, 0.245])
  for (const x of [-0.3, 0.3]) {
    block(g, f.glossy, IRON, [0.045, 0.02, 0.53], [x, 0.555, 0], 0.006)
    block(g, f.glossy, IRON, [0.045, 0.2, 0.02], [x, 0.46, 0.262], 0.006)
  }
  block(g, f.glossy, BRASS, [0.07, 0.09, 0.012], [0, 0.44, 0.25], 0.008)
  fine(g, f.matte, IRON, [0.012, 0.03, 0.004], [0, 0.43, 0.258])
  cushion(g, f, CREAM, [0.6, 0.07, 0.36], [0.02, 0.585, -0.02], 0.03).rotation.y = 0.06
  cushion(g, f, DUSK, [0.58, 0.06, 0.34], [0.03, 0.645, -0.03], 0.03).rotation.y = 0.06
  for (let k = 0; k < 3; k++) fine(g, f.matte, CREAM, [0.58, 0.062, 0.025], [0.03, 0.646, -0.13 + k * 0.1]).rotation.y = 0.06
}

const butcherBlock: Build = (g, f) => {
  for (let k = 0; k < 5; k++) block(g, f.matte, [0xc89a66, 0xb98a58, 0xd1a673, 0xbe9060, 0xc89a66][k], [0.8, 0.1, 0.12], [0, 0.86, -0.24 + k * 0.12], 0.008)
  for (const x of [-0.35, 0.35]) for (const z of [-0.25, 0.25]) block(g, f.matte, PINE, [0.07, 0.81, 0.07], [x, 0.405, z], 0.012)
  for (let k = 0; k < 5; k++) fine(g, f.matte, PINE, [0.72, 0.025, 0.08], [0, 0.2, -0.22 + k * 0.11])
  block(g, f.matte, 0xc8ad7c, [0.34, 0.16, 0.26], [-0.14, 0.3, 0], 0.03)
  for (let k = 0; k < 5; k++) blob(g, f.matte, [0xc9874a, 0xd9a35c, 0xb9733f][k % 3], 0.045, [-0.24 + (k % 3) * 0.08, 0.4, -0.06 + Math.floor(k / 3) * 0.1], [1, 0.9, 1])
  block(g, f.matte, 0xa77a4e, [0.3, 0.025, 0.22], [0.12, 0.925, 0.05], 0.01).rotation.y = 0.2
  blob(g, f.matte, 0xc08a4c, 0.1, [0.12, 0.97, 0.05], [1.3, 0.55, 0.8], true).rotation.y = 0.2
  turned(g, f.glossy, 0xdfe6e3, 'bowl', [[0.001, 0], [0.04, 0], [0.09, 0.05], [0.1, 0.08], [0.09, 0.08], [0.035, 0.015], [0.001, 0.015]], [-0.22, 0.91, -0.12], 18, false)
}

const kitchenStool: Build = (g, f) => {
  turned(g, f.matte, HONEY, 'stool-seat', [[0.001, 0.6], [0.17, 0.6], [0.185, 0.615], [0.18, 0.64], [0.001, 0.645]], [0, 0, 0], 28)
  for (let k = 0; k < 4; k++) {
    const holder = new THREE.Group()
    holder.rotation.y = (k * Math.PI) / 2 + Math.PI / 4
    rod(holder, f.matte, HONEY, 0.018, 0.62, [0.15, 0.3, 0], 'y', 0.015, 8).rotation.z = 0.12
    g.add(holder)
  }
  ring(g, f.matte, HONEY, 0.165, 0.011, [0, 0.22, 0], 5, 28).rotation.x = Math.PI / 2
}

const wallShelf: Build = (g, f) => {
  const y = 1.62
  block(g, f.matte, OAK, [0.86, 0.04, 0.22], [0, y, 0.11], 0.01)
  for (const x of [-0.32, 0.32]) {
    block(g, f.matte, OAK, [0.035, 0.18, 0.025], [x, y - 0.1, 0.015], 0.006)
    block(g, f.matte, OAK, [0.035, 0.03, 0.18], [x, y - 0.035, 0.1], 0.006)
    fine(g, f.matte, OAK, [0.03, 0.2, 0.03], [x, y - 0.1, 0.1]).rotation.x = 0.75
  }
  for (const [x, color, h] of [[-0.3, 0xc9a77a, 0.18], [-0.18, 0x9fb3a3, 0.22], [-0.06, 0xe9e1cf, 0.15]] as const)
    turned(g, f.glossy, color, `shelf-jar-${h}`, [[0.001, 0], [0.045, 0], [0.05, h * 0.8], [0.035, h], [0.038, h + 0.02], [0.001, h + 0.02]], [x, y + 0.02, 0.11], 14, false)
  pottedPlant(g, f, [0.24, y + 0.02, 0.11], 1)
  fine(g, f.glossy, BRASS, [0.6, 0.012, 0.012], [-0.05, y - 0.12, 0.05])
  for (let k = 0; k < 3; k++) turned(g, f.glossy, [0xe9e1cf, 0xc9876a, 0x7f93a3][k], 'hung-mug', [[0.001, 0], [0.03, 0], [0.034, 0.08], [0.03, 0.08], [0.026, 0.008], [0.001, 0.008]], [-0.28 + k * 0.17, y - 0.24, 0.07], 12, false)
}

const writingDesk: Build = (g, f, glows) => {
  block(g, f.matte, WALNUT, [1.44, 0.04, 0.62], [0, 0.78, -0.08], 0.015)
  block(g, f.matte, WALNUT, [0.44, 0.74, 0.56], [-0.48, 0.38, -0.08], 0.012)
  for (let k = 0; k < 3; k++) {
    fine(g, f.matte, shade(WALNUT, 1.12), [0.38, 0.2, 0.012], [-0.48, 0.62 - k * 0.235, 0.205])
    blob(g, f.glossy, BRASS, 0.016, [-0.48, 0.62 - k * 0.235, 0.215])
  }
  for (const z of [-0.33, 0.17]) block(g, f.matte, WALNUT, [0.05, 0.76, 0.05], [0.66, 0.38, z], 0.012)
  block(g, f.matte, WALNUT, [0.05, 0.06, 0.5], [0.66, 0.1, -0.08], 0.01)
  const back = -0.31
  block(g, f.matte, WALNUT, [1.36, 0.32, 0.18], [0, 0.96, back], 0.012)
  for (let k = 0; k < 4; k++) fine(g, f.matte, shade(WALNUT, 0.55), [0.28, 0.12, 0.02], [-0.48 + k * 0.32, 1.0, back + 0.081])
  for (let k = 0; k < 4; k++) fine(g, f.matte, CREAM, [0.2, 0.06, 0.012], [-0.48 + k * 0.32, 0.995, back + 0.085]).rotation.z = (k - 1.5) * 0.04
  fine(g, f.matte, 0xf5f0e4, [0.3, 0.02, 0.22], [0.0, 0.81, 0.03]).rotation.y = -0.15
  fine(g, f.matte, 0x8c5a46, [0.16, 0.03, 0.22], [-0.25, 0.815, 0.03]).rotation.y = 0.1
  turned(g, f.glossy, 0x6f8f7a, 'pen-pot', [[0.001, 0], [0.035, 0], [0.035, 0.1], [0.03, 0.1], [0.03, 0.008], [0.001, 0.008]], [0.3, 0.8, -0.1], 12, false)
  for (let k = 0; k < 3; k++) rod(g, f.matte, [MUSTARD, RUST, 0x4f5f58][k], 0.005, 0.15, [0.29 + k * 0.012, 0.92, -0.1], 'y', 0.005, 5).rotation.z = (k - 1) * 0.15
  turned(g, f.glossy, BRASS, 'desk-lamp-foot', [[0.001, 0], [0.07, 0], [0.06, 0.025], [0.01, 0.035], [0.001, 0.035]], [0.5, 0.8, -0.15], 18)
  rod(g, f.glossy, BRASS, 0.01, 0.34, [0.5, 0.97, -0.15], 'y', 0.01, 8)
  rod(g, f.glossy, BRASS, 0.01, 0.2, [0.42, 1.15, -0.1], 'y', 0.01, 8).rotation.set(0.5, 0, 1.1)
  const shadeMesh = new THREE.Mesh(tinted('fur-desk-shade', 0xffffff, () => new THREE.CylinderGeometry(0.035, 0.1, 0.12, 20, 1, true)), glows.shade)
  shadeMesh.position.set(0.33, 1.13, -0.05)
  g.add(shadeMesh)
}

const woolRug: Build = (g, f) => {
  fine(g, f.matte, 0x4a4542, [2.8, 0.013, 1.8], [0, 0.057, 0])
  fine(g, f.matte, 0xe6dcc6, [2.6, 0.015, 1.6], [0, 0.058, 0])
  fine(g, f.matte, RUST, [2.44, 0.016, 1.44], [0, 0.059, 0])
  fine(g, f.matte, 0xe9e0cc, [2.4, 0.017, 1.4], [0, 0.06, 0])
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 5; j++) {
      if ((i + j) % 2) continue
      const diamond = fine(g, f.matte, [SAGE, MUSTARD, DUSK][(i + j) % 3], [0.13, 0.018, 0.13], [-1.0 + i * 0.25, 0.061, -0.5 + j * 0.25])
      diamond.rotation.y = Math.PI / 4
    }
  for (const x of [-1.42, 1.42]) for (let k = 0; k < 22; k++) fine(g, f.matte, 0xe6dcc6, [0.05, 0.006, 0.014], [x, 0.054, -0.84 + k * 0.08])
}

const woodStove: Build = (g, f, glows) => {
  block(g, f.matte, 0x6f6b66, [0.9, 0.05, 0.9], [0, 0.07, 0], 0.012)
  for (const x of [-0.2, 0.2]) for (const z of [-0.15, 0.15]) rod(g, f.glossy, IRON, 0.028, 0.16, [x, 0.17, z], 'y', 0.02, 8)
  const enamel = 0x2f4a3e
  block(g, f.glossy, enamel, [0.56, 0.56, 0.46], [0, 0.52, 0], 0.05)
  block(g, f.glossy, IRON, [0.6, 0.05, 0.5], [0, 0.82, 0], 0.02)
  block(g, f.glossy, IRON, [0.6, 0.06, 0.5], [0, 0.25, 0], 0.02)
  block(g, f.glossy, IRON, [0.38, 0.32, 0.03], [0, 0.52, 0.235], 0.02)
  block(g, glows.ember, 0xffffff, [0.28, 0.22, 0.012], [0, 0.52, 0.252], 0.01)
  for (const x of [-0.07, 0.07]) fine(g, f.glossy, IRON, [0.012, 0.22, 0.012], [x, 0.52, 0.258])
  rod(g, f.glossy, BRASS, 0.012, 0.1, [0.17, 0.52, 0.27], 'y', 0.012, 8)
  rod(g, f.glossy, IRON, 0.075, 2.15, [0, 1.9, -0.08], 'y', 0.075, 16)
  ring(g, f.glossy, IRON, 0.08, 0.012, [0, 1.1, -0.08], 4, 18).rotation.x = Math.PI / 2
  turned(g, f.glossy, 0xb8b0a4, 'kettle', [[0.001, 0], [0.08, 0], [0.095, 0.05], [0.085, 0.11], [0.04, 0.14], [0.02, 0.15], [0.001, 0.15]], [0.12, 0.845, 0.08], 18, false)
  rod(g, f.glossy, 0xb8b0a4, 0.012, 0.1, [0.22, 0.93, 0.08], 'y', 0.008, 8).rotation.z = -0.9
  const handle = ring(g, f.glossy, IRON, 0.07, 0.008, [0.12, 0.99, 0.08], 4, 16, false)
  handle.scale.y = 0.7
}

function framedPrint(g: THREE.Group, f: Finishes, x: number, y: number, art: (at: V3) => void) {
  for (const [w, h, dx, dy] of [[0.28, 0.025, 0, 0.18], [0.28, 0.025, 0, -0.18], [0.025, 0.38, -0.128, 0], [0.025, 0.38, 0.128, 0]] as const)
    block(g, f.matte, OAK, [w, h, 0.03], [x + dx, y + dy, 0.016], 0.006)
  block(g, f.matte, 0xf4ecd8, [0.24, 0.34, 0.012], [x, y, 0.01], 0.002)
  art([x, y, 0.018])
}

const leafShape = (w: number, h: number) => () => {
  const shape = new THREE.Shape().moveTo(0, -h / 2)
  shape.quadraticCurveTo(w, -h / 4, 0, h / 2)
  return shape.quadraticCurveTo(-w, -h / 4, 0, -h / 2)
}

const botanicalPrints: Build = (g, f) => {
  const y = 1.75
  framedPrint(g, f, -0.3, y, ([x, py, z]) => {
    fine(g, f.matte, 0x5b7a3c, [0.006, 0.24, 0.002], [x, py - 0.02, z])
    for (let k = 0; k < 5; k++)
      for (const side of [-1, 1]) {
        const leaf = painted(g, f.matte, 0x6f8f4f, 'fern-leaf', leafShape(0.02, 0.07), [x + side * 0.03, py - 0.09 + k * 0.045, z + 0.001])
        leaf.rotation.z = side * -1.1
        leaf.scale.setScalar(1 - k * 0.12)
      }
  })
  framedPrint(g, f, 0, y + 0.06, ([x, py, z]) => {
    painted(g, f.matte, 0x4f7a4a, 'big-leaf', leafShape(0.11, 0.24), [x, py, z])
    fine(g, f.matte, 0x8fb07a, [0.004, 0.22, 0.002], [x, py, z + 0.002])
  })
  framedPrint(g, f, 0.3, y, ([x, py, z]) => {
    fine(g, f.matte, 0x5b7a3c, [0.006, 0.18, 0.002], [x, py - 0.05, z])
    for (let k = 0; k < 6; k++) {
      const petal = painted(g, f.matte, 0xd9897a, 'petal', leafShape(0.03, 0.07), [x, py + 0.06, z + 0.001])
      petal.rotation.z = (k / 6) * Math.PI * 2
      petal.position.x += Math.sin(petal.rotation.z) * -0.03
      petal.position.y += Math.cos(petal.rotation.z) * 0.03
    }
    painted(g, f.matte, MUSTARD, 'heart', () => new THREE.Shape().absarc(0, 0, 0.015, 0, Math.PI * 2, false), [x, py + 0.06, z + 0.002])
    const leaf = painted(g, f.matte, 0x6f8f4f, 'side-leaf', leafShape(0.025, 0.06), [x + 0.03, py - 0.06, z + 0.001])
    leaf.rotation.z = -0.9
  })
}

const tallClock: Build = (g, f) => {
  const z = -0.25
  block(g, f.matte, WALNUT, [0.52, 0.34, 0.34], [0, 0.17, z], 0.015)
  block(g, f.matte, shade(WALNUT, 0.9), [0.56, 0.04, 0.38], [0, 0.35, z], 0.012)
  block(g, f.matte, WALNUT, [0.4, 1.06, 0.26], [0, 0.89, z], 0.012)
  block(g, f.glossy, 0xa9b8b8, [0.22, 0.7, 0.01], [0, 0.95, z + 0.133], 0.004)
  rod(g, f.glossy, BRASS, 0.006, 0.5, [0, 1.05, z + 0.12], 'y', 0.006, 5)
  mesh(g, tinted('fur-pendulum', BRASS, cylinderOf(0.05, 0.05, 0.012, 18)), f.glossy, [0, 0.78, z + 0.12], false).rotation.x = Math.PI / 2
  block(g, f.matte, shade(WALNUT, 0.9), [0.48, 0.05, 0.32], [0, 1.44, z], 0.012)
  block(g, f.matte, WALNUT, [0.5, 0.44, 0.32], [0, 1.68, z], 0.015)
  const arch = mesh(g, tinted('fur-clock-arch', WALNUT, () => new THREE.CylinderGeometry(0.25, 0.25, 0.32, 24, 1, false, -Math.PI / 2, Math.PI)), f.matte, [0, 1.9, z])
  arch.rotation.x = -Math.PI / 2
  mesh(g, tinted('fur-tall-face', CREAM, () => new THREE.CircleGeometry(0.15, 28)), f.matte, [0, 1.68, z + 0.162], false)
  ring(g, f.glossy, BRASS, 0.155, 0.008, [0, 1.68, z + 0.163], 4, 28, false)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    fine(g, f.matte, 0x3a2c22, [0.01, 0.025, 0.004], [Math.sin(a) * 0.125, 1.68 + Math.cos(a) * 0.125, z + 0.166]).rotation.z = -a
  }
  fine(g, f.matte, 0x2a2420, [0.012, 0.08, 0.004], [-0.025, 1.7, z + 0.17]).rotation.z = 0.8
  fine(g, f.matte, 0x2a2420, [0.008, 0.11, 0.004], [0.03, 1.72, z + 0.172]).rotation.z = -0.6
  for (const x of [-0.2, 0, 0.2]) turned(g, f.glossy, BRASS, 'clock-finial', [[0.001, 0], [0.02, 0], [0.025, 0.03], [0.01, 0.06], [0.001, 0.07]], [x, x ? 1.92 : 2.15, z], 10)
}

const daybed: Build = (g, f) => {
  for (const x of [-0.94, 0.94]) {
    for (const z of [-0.38, 0.38]) block(g, f.matte, OAK, [0.07, 0.9, 0.07], [x, 0.45, z], 0.015)
    block(g, f.matte, OAK, [0.06, 0.06, 0.8], [x, 0.86, 0], 0.015)
    for (let k = 0; k < 5; k++) rod(g, f.matte, OAK, 0.014, 0.4, [x, 0.64, -0.26 + k * 0.13], 'y', 0.014, 8).castShadow = false
  }
  block(g, f.matte, OAK, [1.88, 0.06, 0.06], [0, 0.86, -0.38], 0.015)
  for (let k = 0; k < 11; k++) rod(g, f.matte, OAK, 0.014, 0.4, [-0.78 + k * 0.156, 0.64, -0.38], 'y', 0.014, 8).castShadow = false
  block(g, f.matte, OAK, [1.88, 0.1, 0.06], [0, 0.32, 0.38], 0.012)
  block(g, f.matte, OAK, [1.88, 0.1, 0.06], [0, 0.32, -0.38], 0.012)
  cushion(g, f, LINEN, [1.82, 0.16, 0.76], [0, 0.44, 0], 0.06)
  cushion(g, f, DUSK, [0.5, 0.36, 0.13], [-0.45, 0.68, -0.28], 0.07).rotation.x = -0.25
  cushion(g, f, CREAM, [0.5, 0.36, 0.13], [0.12, 0.68, -0.28], 0.07).rotation.x = -0.25
  rod(g, f.matte, MUSTARD, 0.09, 0.62, [-0.83, 0.61, 0.02], 'z', 0.09, 16)
  cushion(g, f, PLUM, [0.46, 0.06, 0.7], [0.62, 0.55, 0.02], 0.03)
  cushion(g, f, shade(PLUM, 1.1), [0.44, 0.05, 0.68], [0.62, 0.6, 0.02], 0.025)
}

const uprightPiano: Build = (g, f) => {
  const wood = 0x4e3224
  const z = -0.22
  block(g, f.glossy, wood, [1.5, 1.28, 0.5], [0, 0.66, z], 0.025)
  block(g, f.glossy, shade(wood, 1.1), [1.56, 0.05, 0.56], [0, 1.32, z + 0.01], 0.02)
  for (const x of [-0.72, 0.72]) {
    block(g, f.glossy, wood, [0.08, 0.72, 0.28], [x, 0.4, z + 0.36], 0.02)
    block(g, f.glossy, wood, [0.08, 0.06, 0.32], [x, 0.03, z + 0.38], 0.015)
  }
  block(g, f.glossy, wood, [1.36, 0.08, 0.28], [0, 0.71, z + 0.37], 0.012)
  fine(g, f.glossy, 0xf6f1e6, [1.32, 0.03, 0.16], [0, 0.765, z + 0.42])
  for (let k = 0; k < 36; k++) fine(g, f.matte, 0xcfc8ba, [0.003, 0.031, 0.16], [-0.65 + k * 0.0371, 0.766, z + 0.42])
  for (let k = 0; k < 35; k++) {
    if ([2, 6, 9, 13, 16, 20, 23, 27, 30, 34].includes(k % 35)) continue
    fine(g, f.glossy, 0x1e1a18, [0.02, 0.025, 0.095], [-0.632 + k * 0.0371, 0.79, z + 0.385])
  }
  block(g, f.glossy, wood, [1.36, 0.16, 0.04], [0, 0.88, z + 0.27], 0.012)
  block(g, f.glossy, wood, [0.7, 0.24, 0.025], [0, 1.08, z + 0.27], 0.01).rotation.x = -0.2
  fine(g, f.matte, 0xf3ecdc, [0.26, 0.2, 0.006], [-0.14, 1.09, z + 0.29]).rotation.x = -0.2
  fine(g, f.matte, 0xf3ecdc, [0.26, 0.2, 0.006], [0.14, 1.09, z + 0.29]).rotation.x = -0.2
  for (const x of [-0.08, 0, 0.08]) fine(g, f.glossy, BRASS, [0.035, 0.02, 0.08], [x, 0.06, z + 0.3])
  fine(g, f.glossy, BRASS, [0.05, 0.02, 0.012], [0, 0.9, z + 0.292])
  pottedPlant(g, f, [0.5, 1.345, z], 1.2)
  block(g, f.matte, WALNUT, [0.18, 0.22, 0.03], [-0.45, 1.46, z - 0.05], 0.008).rotation.x = -0.15
  fine(g, f.matte, 0xbfd6dd, [0.13, 0.16, 0.004], [-0.45, 1.46, z - 0.033]).rotation.x = -0.15
}

const quiltedBed: Build = (g, f) => {
  for (const x of [-0.84, 0.84]) {
    block(g, f.matte, OAK, [0.08, 1.24, 0.08], [x, 0.62, -0.86], 0.02)
    block(g, f.matte, OAK, [0.08, 0.66, 0.08], [x, 0.33, 0.86], 0.02)
    block(g, f.matte, OAK, [0.05, 0.14, 1.66], [x, 0.3, 0], 0.012)
  }
  block(g, f.matte, OAK, [1.62, 0.62, 0.05], [0, 0.86, -0.86], 0.015)
  for (let k = 0; k < 3; k++) fine(g, f.matte, shade(OAK, 0.9), [0.46, 0.46, 0.012], [-0.52 + k * 0.52, 0.86, -0.83])
  block(g, f.matte, OAK, [1.62, 0.3, 0.05], [0, 0.44, 0.86], 0.015)
  cushion(g, f, CREAM, [1.6, 0.22, 1.66], [0, 0.48, 0], 0.06)
  for (const x of [-0.38, 0.38]) cushion(g, f, 0xf4eee2, [0.62, 0.15, 0.36], [x, 0.66, -0.6], 0.08).rotation.x = -0.18
  const colors = [RUST, CREAM, SAGE, MUSTARD, DUSK, OATMEAL]
  cushion(g, f, shade(CREAM, 0.95), [1.66, 0.06, 1.22], [0, 0.6, 0.24], 0.03)
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 4; j++) fine(g, f.matte, colors[(i * 2 + j * 3) % colors.length], [0.3, 0.012, 0.28], [-0.66 + i * 0.33, 0.635, -0.22 + j * 0.31])
  for (const x of [-0.835, 0.835]) {
    block(g, f.matte, shade(CREAM, 0.95), [0.03, 0.34, 1.22], [x, 0.46, 0.24], 0.012)
    for (let j = 0; j < 4; j++) fine(g, f.matte, colors[(j * 3 + (x > 0 ? 4 : 0)) % colors.length], [0.032, 0.3, 0.28], [x, 0.46, -0.22 + j * 0.31])
  }
  cushion(g, f, SAGE, [1.4, 0.06, 0.3], [0, 0.66, 0.66], 0.025)
}

const BUILDS: Record<string, Build> = {
  plant_stand: plantStand,
  side_table: sideTable,
  landscape,
  braided_rug: braidedRug,
  armchair,
  floor_lamp: floorLamp,
  dining_chair: diningChair,
  linen_curtains: linenCurtains,
  bookshelf,
  coffee_table: coffeeTable,
  dining_table: diningTable,
  round_mirror: roundMirror,
  sofa,
  kitchen_dresser: kitchenDresser,
  striped_runner: stripedRunner,
  wall_clock: wallClock,
  blanket_chest: blanketChest,
  butcher_block: butcherBlock,
  kitchen_stool: kitchenStool,
  wall_shelf: wallShelf,
  writing_desk: writingDesk,
  velvet_curtains: velvetCurtains,
  wool_rug: woolRug,
  wood_stove: woodStove,
  botanical_prints: botanicalPrints,
  tall_clock: tallClock,
  daybed,
  upright_piano: uprightPiano,
  quilted_bed: quiltedBed,
}

export const hasModel = (key: string) => key in BUILDS

// An authored piece's parts by the role its file names: the matte `Body`, the glazed `Gloss`, the `Flat` of a rug or
// a canvas, painted matte but casting no shadow, the `Lamp` shade on the shared glow and a stove's fire, its `Ember`,
// on the hearth's. Curtains draw each drape
// under `Left` or `Right` about its own edge of the window, and the pole between the edges under `Rail`, one long. A
// part in any other role is left out.
function authored(group: THREE.Group, parts: Map<string, THREE.BufferGeometry>, f: Finishes, glows: Glows, span: number) {
  const paints: Record<string, [THREE.Material, boolean]> = {
    Body: [f.matte, true],
    Gloss: [f.glossy, true],
    Flat: [f.matte, false],
    Lamp: [glows.shade, false],
    Ember: [glows.ember, false],
  }
  for (const [name, geometry] of parts) {
    const [layer, role] = name.includes('_') ? name.split('_') : ['', name]
    if (!Object.hasOwn(paints, role)) {
      console.warn(`[furnitureModels] Skipped part ${name}`)
      continue
    }
    const [paint, shadow] = paints[role]
    const part = new THREE.Mesh(geometry, paint)
    part.castShadow = shadow
    part.receiveShadow = true
    if (layer === 'Left' || layer === 'Right') part.position.x = ((layer === 'Left' ? -1 : 1) * span) / 2
    if (layer === 'Rail') part.scale.x = span
    group.add(part)
  }
}

export function pieceModel(key: string, f: Finishes, glows: Glows, span = 1) {
  const group = new THREE.Group()
  const parts = pieceParts(key)
  if (parts) authored(group, parts, f, glows, span)
  else BUILDS[key]?.(group, f, glows, span)
  return group
}
