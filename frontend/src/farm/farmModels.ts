import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Builder, finishMaterial } from '../world/plants/kit'
import { isShared, keep, letGo } from '../world/shared'
import type { PlannedBuilding } from './farmPlan'
import { outline, shadowChild, slim } from './slim'

const geometries = new Map<string, THREE.BufferGeometry>()
export function geo(key: string, make: () => THREE.BufferGeometry) {
  let found = geometries.get(key)
  if (!found) {
    found = make()
    geometries.set(key, found)
    keep(found)
  }
  return found
}

const outlines = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()
// The shape a shared geometry casts into the shadow map, kept for the page like it and freed with it.
export function outlineOf(geometry: THREE.BufferGeometry) {
  let found = outlines.get(geometry)
  if (!found) {
    const made = keep(outline(geometry))
    geometry.addEventListener('dispose', () => made.dispose())
    outlines.set(geometry, made)
    found = made
  }
  return found
}

const materials = new Map<string, THREE.MeshStandardMaterial>()
export function paint(color: number, roughness = 0.85) {
  const key = `${color}-${roughness}`
  let found = materials.get(key)
  if (!found) {
    found = new THREE.MeshStandardMaterial({ color, roughness })
    materials.set(key, found)
    keep(found)
  }
  return found
}

export { isShared }

// Frees what one build made for itself: its geometries, materials, textures and instance buffers.
export function disposeOwned(root: THREE.Object3D) {
  letGo(root)
  const owned = new Set<{ dispose(): void }>()
  root.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) owned.add(object)
    if (!(object instanceof THREE.Mesh)) return
    if (!isShared(object.geometry)) owned.add(object.geometry)
    for (const material of [object.material].flat()) {
      if (isShared(material)) continue
      owned.add(material)
      for (const value of Object.values(material)) if (value instanceof THREE.Texture && !isShared(value)) owned.add(value)
    }
  })
  owned.forEach((resource) => resource.dispose())
}

export const rounded = (w: number, h: number, d: number, r = 0.04) =>
  geo(`box-${w}-${h}-${d}-${r}`, () => slim(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2))))
export const cylinder = (top: number, bottom: number, h: number, segments = 20) =>
  geo(`cyl-${top}-${bottom}-${h}-${segments}`, () => new THREE.CylinderGeometry(top, bottom, h, segments))
export const ball = (r: number) => geo(`ball-${r}`, () => new THREE.SphereGeometry(r, 18, 12))
export const lathe = (key: string, points: [number, number][], segments = 32) =>
  geo(key, () => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments))

// Small parts of many colours drawn with one material, the plants' own matte finish: the colour rides on the
// geometry, which carries no uv so it merges with the plant kit's leaves and flowers.
export const TINT = finishMaterial('matte', { sway: false })
keep(TINT)
export function tinted(key: string, color: number, make: () => THREE.BufferGeometry) {
  return geo(`${key}-${color}`, () => {
    const geometry = make().deleteAttribute('uv')
    const { r, g, b } = new THREE.Color(color)
    const colors = Array.from({ length: geometry.attributes.position.count }, () => [r, g, b]).flat()
    return geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  })
}

export function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  shadow = true,
) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

const WOOD = 0x9b6b43
export const DARK_WOOD = 0x6b4a2f
export const METAL = 0x3c434d

export const LAMP = [0xf3e6c4, 0xffb347, 1.6] as const

// Everything that lights up in the evening: window glass, lamp glass and the few lamps that cast light.
export class Glow {
  private materials: { material: THREE.MeshStandardMaterial; peak: number }[] = []
  private lights: { light: THREE.PointLight; peak: number }[] = []
  level = 0
  readonly window = this.material(0x4a5a66, 0xff8a1e, 0.7)
  readonly lamp = this.material(...LAMP)
  readonly bulb = this.material(0xfff3d6, 0xffb04a, 2.2)
  readonly halo = Object.assign(this.material(0x000000, 0xff9a3c, 0.28), {
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  // The porch lantern, lit from dusk, and the cottage windows once it has a hearth, warm whenever the fire is lit.
  readonly lantern = this.own(LAMP[0], LAMP[1])
  readonly hearth = this.own(0x4a5a66, 0xff8a1e)
  private lit = 0
  private fire = 0

  material(color: number, emissive: number, peak: number) {
    const material = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0, roughness: 0.4 })
    this.materials.push({ material, peak })
    keep(material)
    return material
  }

  private own(color: number, emissive: number) {
    const material = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0, roughness: 0.4 })
    keep(material)
    return material
  }

  light(parent: THREE.Object3D, x: number, y: number, z: number, peak: number, distance: number) {
    const light = new THREE.PointLight(0xffc66b, this.level * peak, distance, 1.6)
    light.position.set(x, y, z)
    parent.add(light)
    this.lights.push({ light, peak })
  }

  set(level: number) {
    this.level = level
    for (const { material, peak } of this.materials) material.emissiveIntensity = level * peak
    for (const { light, peak } of this.lights) light.intensity = level * peak
    this.halo.opacity = level
    this.warm()
  }

  setHome(lit: number, fire: number) {
    this.lit = lit
    this.fire = fire
    this.warm()
  }

  private warm() {
    this.lantern.emissiveIntensity = this.lit * LAMP[2]
    this.hearth.emissiveIntensity = Math.max(this.level, this.fire * 0.5) * 0.85
  }

  // The lamps of land that is being replaced, or of one building in it.
  forgetLights(building?: THREE.Object3D) {
    this.lights = building ? this.lights.filter(({ light }) => light.parent !== building) : []
  }

  dispose() {
    for (const { material } of this.materials) material.dispose()
    this.lantern.dispose()
    this.hearth.dispose()
  }
}

function prism(span: number, rise: number, length: number) {
  return geo(`prism-${span}-${rise}-${length}`, () => {
    const shape = new THREE.Shape()
    shape.moveTo(-span / 2, 0)
    shape.lineTo(span / 2, 0)
    shape.lineTo(0, rise)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false })
      .rotateY(Math.PI / 2)
      .translate(-length / 2, 0, 0)
  })
}

// A pitched roof with its ridge along x, sitting on walls `span` deep at height `y`, with gable ends filled in.
export function roof(parent: THREE.Object3D, length: number, span: number, rise: number, color: number, wall: number, y: number) {
  part(parent, prism(span, rise, length - 0.04), paint(wall), 0, y, 0)
  const half = span / 2 + 0.28
  const slope = Math.hypot(half, rise)
  for (const side of [-1, 1]) {
    const slab = part(parent, rounded(length + 0.45, 0.14, slope + 0.08, 0.05), paint(color, 0.7), 0, y + rise / 2, (side * half) / 2)
    slab.rotation.x = side * Math.atan2(rise, half)
  }
}

export function door(parent: THREE.Object3D, x: number, front: number, base: number, color = DARK_WOOD) {
  part(parent, rounded(0.78, 1.42, 0.09, 0.03), paint(color), x, base + 0.71, front + 0.02)
  part(parent, ball(0.045), paint(0xe3c36b, 0.4), x + 0.25, base + 0.7, front + 0.09, false)
  part(parent, rounded(1.05, 0.1, 0.42, 0.03), paint(0xb0a89a), x, 0.05, front + 0.24)
}

export function window(parent: THREE.Object3D, glass: THREE.Material, x: number, y: number, front: number, w = 0.72, h = 0.68) {
  part(parent, rounded(w + 0.16, h + 0.16, 0.08, 0.03), paint(DARK_WOOD), x, y, front + 0.01)
  part(parent, rounded(w, h, 0.06, 0.01), glass, x, y, front + 0.04, false)
  part(parent, rounded(0.05, h, 0.08, 0.01), paint(DARK_WOOD), x, y, front + 0.06, false)
  part(parent, rounded(w, 0.05, 0.08, 0.01), paint(DARK_WOOD), x, y, front + 0.06, false)
  part(parent, rounded(w + 0.3, 0.07, 0.16, 0.02), paint(0xe9dcc4), x, y - h / 2 - 0.1, front + 0.07)
}

export function wallLamp(parent: THREE.Object3D, glow: Glow, x: number, y: number, front: number) {
  part(parent, rounded(0.06, 0.06, 0.2, 0.02), paint(METAL, 0.5), x, y + 0.2, front + 0.1)
  part(parent, rounded(0.2, 0.26, 0.2, 0.04), glow.lamp, x, y, front + 0.2, false)
  part(parent, cylinder(0.02, 0.17, 0.12, 4), paint(METAL, 0.5), x, y + 0.19, front + 0.2).rotation.y = Math.PI / 4
}

function shed({ w: width, d: depth, door: doorX }: PlannedBuilding, glow: Glow) {
  const group = new THREE.Group()
  const w = width - 0.5
  const d = depth - 0.6
  const top = 1.95
  part(group, rounded(w + 0.16, 0.12, d + 0.16, 0.04), paint(0x9c958a), 0, 0.06, 0)
  part(group, rounded(w, top, d, 0.06), paint(0xb07c4f), 0, top / 2, 0)
  for (let k = 1; k < 7; k++)
    part(group, rounded(0.03, top - 0.1, 0.03, 0.01), paint(0x8f6238), -w / 2 + (k * w) / 7, top / 2, d / 2 + 0.01, false)
  const gable = new THREE.Group()
  gable.position.y = top
  gable.rotation.y = Math.PI / 2
  roof(gable, d, w, 0.9, 0x5f6b73, 0xb07c4f, 0)
  group.add(gable)
  part(group, cylinder(0.17, 0.17, 0.06, 24), glow.window, 0, top + 0.35, d / 2 + 0.01, false).rotation.x = Math.PI / 2
  part(group, rounded(1.0, 1.4, 0.09, 0.03), paint(0x7a4e2c), doorX, 0.72, d / 2 + 0.02)
  for (const side of [-1, 1])
    part(group, rounded(0.07, 1.55, 0.04, 0.01), paint(0x5e3d22), doorX, 0.72, d / 2 + 0.08, false).rotation.z = side * 0.62
  return group
}

export type Sign = (text: string, w: number, h: number) => THREE.Mesh

function shop({ w: width, d: depth, door: doorX }: PlannedBuilding, glow: Glow, sign: Sign) {
  const group = new THREE.Group()
  const w = width - 0.3
  const d = depth - 0.6
  const base = 0.22
  const top = base + 2.8
  part(group, rounded(w + 0.2, base, d + 0.2, 0.06), paint(0x9c958a), 0, base / 2, 0)
  part(group, rounded(w, 2.8, d, 0.08), paint(0x86b8ae), 0, base + 1.4, 0)
  roof(group, w, d, 1.2, 0x4f5d80, 0x86b8ae, top)
  const front = d / 2
  door(group, doorX, front, base, 0x5b4636)
  window(group, glow.window, doorX - 1.45, 1.35, front, 0.95, 0.8)
  window(group, glow.window, doorX + 1.45, 1.35, front, 0.95, 0.8)
  const stripes = 9
  for (let k = 0; k < stripes; k++) {
    const stripe = part(
      group,
      rounded(w / stripes + 0.01, 0.05, 0.7, 0.02),
      paint(k % 2 ? 0xfaf3e3 : 0xd9534f, 0.8),
      -w / 2 + (k + 0.5) * (w / stripes),
      2.05,
      front + 0.32,
    )
    stripe.rotation.x = 0.38
  }
  part(group, rounded(2.3, 0.56, 0.08, 0.03), paint(DARK_WOOD), doorX, top - 0.48, front + 0.03)
  const plate = sign('Shop', 2.1, 0.42)
  plate.position.set(doorX, top - 0.48, front + 0.075)
  group.add(plate)
  wallLamp(group, glow, doorX + 0.75, 1.7, front)
  glow.light(group, doorX + 0.75, 1.7, front + 0.7, 9, 9)
  return group
}

// A static model drawn as one mesh per material and shadow setting, so a building costs a few draw calls, not dozens.
interface Part {
  material: THREE.Material
  shadow: boolean
  geometries: THREE.BufferGeometry[]
}

export function merged(model: THREE.Group) {
  model.updateMatrixWorld(true)
  const parts = new Map<string, Part>()
  const lights: THREE.PointLight[] = []
  model.traverse((child) => {
    if (child instanceof THREE.PointLight) lights.push(child)
    if (!(child instanceof THREE.Mesh) || Array.isArray(child.material)) return
    const key = `${child.material.uuid}-${child.castShadow}`
    const part: Part = parts.get(key) ?? { material: child.material, shadow: child.castShadow, geometries: [] }
    const geometry: THREE.BufferGeometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()
    part.geometries.push(geometry.applyMatrix4(child.matrixWorld))
    parts.set(key, part)
    if (!isShared(child.geometry)) child.geometry.dispose()
  })
  const out = new THREE.Group()
  for (const { material, shadow, geometries } of parts.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    // A vertex-coloured part casts from its outline. A plain-coloured one keeps casting itself: one that cast no shadow
    // of its own would read as ground to the rain, which wets it.
    if (shadow && material.vertexColors) shadowChild(mesh, outline(mesh.geometry))
    out.add(mesh)
  }
  for (const light of lights) {
    light.position.setFromMatrixPosition(light.matrixWorld)
    out.add(light)
  }
  return out
}

// The shed or the shop built here in code, which stands only when its authored model could not be had.
export function buildingModel(building: PlannedBuilding, glow: Glow, sign: Sign) {
  if (building.name === 'shed') return merged(shed(building, glow))
  return merged(shop(building, glow, sign))
}

// A low gate: two posts and a beam, and the yard's name on a board beside the path, on the side away from any door.
export function gate(name: string, sign: Sign, side: 1 | -1 = -1) {
  const group = new THREE.Group()
  for (const post of [-1, 1]) part(group, rounded(0.16, 1.5, 0.16, 0.04), paint(WOOD), post * 0.6, 0.75, 0)
  part(group, rounded(1.62, 0.14, 0.2, 0.04), paint(WOOD), 0, 1.45, 0)
  const x = side * 2.05
  for (const leg of [-0.9, 0.9]) part(group, rounded(0.12, 0.85, 0.12, 0.03), paint(WOOD), x + leg, 0.42, 0)
  const board = new THREE.Group()
  board.position.set(x, 1.05, 0)
  board.rotation.x = -0.45
  part(board, rounded(2.5, 0.66, 0.1, 0.04), paint(DARK_WOOD), 0, 0, 0)
  for (const face of [-1, 1]) {
    const plate = sign(name, 2.34, 0.52)
    plate.position.set(0, 0, face * 0.055)
    plate.rotation.y = face > 0 ? 0 : Math.PI
    board.add(plate)
  }
  group.add(board)
  return merged(group)
}

export const FENCE = {
  post: () => rounded(0.13, 0.78, 0.13, 0.03),
  rail: () => rounded(1, 0.07, 0.05, 0.02),
  material: () => paint(WOOD),
}

function pool() {
  const size = 64
  const data = new Uint8Array(size * size * 4).fill(255)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const r = Math.hypot(i + 0.5 - size / 2, j + 0.5 - size / 2) / (size / 2)
      data[(j * size + i) * 4 + 3] = 255 * (1 - THREE.MathUtils.smoothstep(r, 0.3, 1))
    }
  const texture = new THREE.DataTexture(data, size, size)
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
const contactPaint = new THREE.MeshBasicMaterial({
  color: 0x2a1c10,
  map: pool(),
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
})
keep(contactPaint)

// The soft shadows pooled under the pots, each one unit across, in one instanced mesh, so the pots sit on the floor
// rather than hovering over it.
export function contactShadows(count: number) {
  const geometry = geo('contact', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2))
  const mesh = new THREE.InstancedMesh(geometry, contactPaint, Math.max(count, 1))
  mesh.count = count
  mesh.frustumCulled = false
  mesh.name = 'contact'
  return mesh
}

const IRON = 0x34383c
const railingPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })
keep(railingPaint)

// A balcony railing: square wooden posts, and between each pair a span one tile long of a flat wooden handrail over
// slim iron balusters and a low iron rail.
export const RAILING = {
  post: () => rounded(0.12, 0.8, 0.12, 0.025),
  span: () =>
    geo('railing-span', () => {
      const b = new Builder()
      const at = (x: number, y: number) => new THREE.Matrix4().makeTranslation(x, y, 0)
      b.add(rounded(1, 0.05, 0.12, 0.02), at(0, 0.765), 'matte', WOOD)
      b.add(geo('railing-rail', () => new THREE.BoxGeometry(1, 0.035, 0.04)), at(0, 0.1), 'matte', IRON)
      const baluster = geo('railing-baluster', () => new THREE.BoxGeometry(0.03, 0.66, 0.03))
      for (const x of [-0.375, -0.125, 0.125, 0.375]) b.add(baluster, at(x, 0.42), 'matte', IRON)
      const [[, merged]] = b.geometries()
      return merged
    }),
  material: railingPaint,
}

function crown(key: string, r: number, y: number, dx: number, dz: number, light: boolean, squash = 0.85) {
  return geo(`crown-${key}${light ? '-light' : ''}`, () => {
    const sphere = light ? new THREE.SphereGeometry(r, 9, 6) : new THREE.SphereGeometry(r, 16, 12)
    const position = sphere.attributes.position
    const v = new THREE.Vector3()
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i)
      const bump = 1 + 0.07 * Math.sin(v.x * 9 + v.y * 4) * Math.cos(v.z * 8 - v.y * 3)
      position.setXYZ(i, v.x * bump + dx, v.y * bump * squash + y, v.z * bump + dz)
    }
    sphere.computeVertexNormals()
    return sphere
  })
}

const pineLayer = (k: number, light: boolean) =>
  geo(`pine-${k}${light ? '-light' : ''}`, () =>
    new THREE.ConeGeometry(0.95 - k * 0.24, 1.25, light ? 7 : 14).translate(0, 1.45 + k * 0.72, 0),
  )

// A leafless crown: a leader rising out of the trunk and limbs forking up and out from it, each with a twig.
function branches() {
  const up = new THREE.Vector3(0, 1, 0)
  const limb = (from: THREE.Vector3, to: THREE.Vector3, base: number, tip: number) => {
    const along = to.clone().sub(from)
    return new THREE.CylinderGeometry(tip, base, along.length(), 6)
      .translate(0, along.length() / 2, 0)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, along.normalize()))
      .translate(from.x, from.y, from.z)
  }
  const parts = [limb(new THREE.Vector3(0, 1.1, 0), new THREE.Vector3(0.05, 2.75, -0.03), 0.1, 0.025)]
  const LIMBS: [number, number, number, number][] = [
    [1.25, 0.3, 0.95, 1.0],
    [1.45, 2.4, 0.85, 1.1],
    [1.7, 4.3, 0.8, 0.95],
    [1.95, 1.4, 0.7, 0.85],
    [2.15, 3.4, 0.55, 0.75],
    [2.4, 5.4, 0.45, 0.6],
  ]
  for (const [height, angle, reach, rise] of LIMBS) {
    const from = new THREE.Vector3(0, height, 0)
    const to = new THREE.Vector3(Math.cos(angle) * reach, height + rise, Math.sin(angle) * reach)
    parts.push(limb(from, to, 0.05, 0.015))
    const fork = from.clone().lerp(to, 0.55)
    const twig = new THREE.Vector3(Math.cos(angle + 0.7) * reach * 0.45, rise * 0.45, Math.sin(angle + 0.7) * reach * 0.45)
    parts.push(limb(fork, fork.clone().add(twig), 0.025, 0.008))
  }
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return merged
}

export const TREE = {
  trunk: (light = false) =>
    geo(`trunk${light ? '-light' : ''}`, () => new THREE.CylinderGeometry(0.1, 0.17, 1.2, light ? 6 : 10).translate(0, 0.6, 0)),
  round: (light = false) => [
    crown('a', 0.95, 1.65, 0, 0, light),
    crown('b', 0.72, 2.25, 0.18, -0.1, light),
    crown('c', 0.52, 2.78, -0.08, 0.06, light),
  ],
  pine: (light = false) => [0, 1, 2].map((k) => pineLayer(k, light)),
  bare: () => geo('bare', branches),
}

function picketFence() {
  const group = new THREE.Group()
  const white = paint(0xf2ece0, 0.7)
  for (const x of [-0.42, 0.42]) part(group, rounded(0.1, 0.72, 0.1, 0.03), white, x, 0.36, 0)
  for (const y of [0.24, 0.5]) part(group, rounded(0.9, 0.06, 0.04, 0.02), white, 0, y, 0.05)
  for (let k = 0; k < 4; k++) {
    part(group, rounded(0.1, 0.58, 0.035, 0.02), white, -0.27 + k * 0.18, 0.31, 0.08)
    part(group, cylinder(0, 0.07, 0.1, 4), white, -0.27 + k * 0.18, 0.65, 0.08).rotation.y = Math.PI / 4
  }
  return group
}

function steppingStones() {
  const group = new THREE.Group()
  const stones: [number, number, number, number, number][] = [
    [-0.18, -0.2, 0.26, 0.2, 0xb8b3a8],
    [0.2, 0.05, 0.22, 0.18, 0xa9a49a],
    [-0.1, 0.28, 0.2, 0.16, 0xc2bdb2],
  ]
  for (const [x, z, sx, sz, color] of stones) {
    const stone = part(group, ball(1), paint(color, 0.95), x, 0, z, false)
    stone.scale.set(sx, 0.05, sz)
  }
  return group
}

function flowerBed() {
  const group = new THREE.Group()
  part(group, rounded(0.86, 0.22, 0.86, 0.05), paint(0x8f6238), 0, 0.11, 0)
  part(group, rounded(0.74, 0.04, 0.74, 0.02), paint(0x4a3426, 1), 0, 0.22, 0, false)
  const petals = [0xff8fab, 0xffd166, 0xffffff, 0xb39ddb, 0xff6f61]
  for (let k = 0; k < 9; k++) {
    const x = ((k % 3) - 1) * 0.23 + (k % 2 ? 0.04 : -0.03)
    const z = (Math.floor(k / 3) - 1) * 0.23
    part(group, ball(0.09), paint(0x4f9e3f), x, 0.29, z, false).scale.y = 0.7
    part(group, cylinder(0.01, 0.01, 0.16, 6), paint(0x4f9e3f), x, 0.36, z, false)
    part(group, ball(0.055), paint(petals[k % petals.length], 0.6), x, 0.45, z)
  }
  return group
}

function arrowBoard() {
  return geo('arrow-board', () => {
    const shape = new THREE.Shape()
    shape.moveTo(-0.3, -0.08)
    shape.lineTo(0.2, -0.08)
    shape.lineTo(0.32, 0)
    shape.lineTo(0.2, 0.08)
    shape.lineTo(-0.3, 0.08)
    shape.closePath()
    const bevel = { bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 2 }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.04, ...bevel }).translate(0, 0, -0.02)
  })
}

function signpost() {
  const group = new THREE.Group()
  part(group, rounded(0.1, 1.3, 0.1, 0.03), paint(WOOD), 0, 0.65, 0)
  const boards: [number, number, number][] = [
    [1.12, 0.12, 0.25],
    [0.88, -0.1, -0.5],
  ]
  for (const [y, x, turn] of boards) {
    const board = part(group, arrowBoard(), paint(0xd9b98a, 0.8), x, y, 0)
    board.rotation.y = turn
    if (x < 0) board.rotation.y += Math.PI
  }
  return group
}

function barrel() {
  const group = new THREE.Group()
  const profile: [number, number][] = [
    [0.001, 0],
    [0.24, 0],
    [0.29, 0.18],
    [0.3, 0.3],
    [0.29, 0.42],
    [0.24, 0.6],
    [0.001, 0.6],
  ]
  part(group, lathe('barrel', profile), paint(0x9b6a3f, 0.8))
  for (const [y, r] of [[0.1, 0.27], [0.3, 0.3], [0.5, 0.27]]) {
    const hoop = geo(`hoop-${r}`, () => new THREE.TorusGeometry(r, 0.018, 8, 32).rotateX(Math.PI / 2))
    part(group, hoop, paint(0x4a4f57, 0.5), 0, y, 0, false)
  }
  part(group, cylinder(0.22, 0.22, 0.02, 24), paint(0x7d5432), 0, 0.6, 0, false)
  return group
}

function lantern(glow: Glow) {
  const group = new THREE.Group()
  part(group, cylinder(0.14, 0.18, 0.12, 16), paint(0x9aa0a6, 0.9), 0, 0.06, 0)
  part(group, cylinder(0.035, 0.045, 1.3, 12), paint(METAL, 0.5), 0, 0.75, 0)
  part(group, rounded(0.24, 0.04, 0.24, 0.01), paint(METAL, 0.5), 0, 1.4, 0)
  part(group, rounded(0.2, 0.28, 0.2, 0.03), glow.lamp, 0, 1.56, 0, false)
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    part(group, rounded(0.025, 0.3, 0.025, 0.01), paint(METAL, 0.5), x * 0.1, 1.56, z * 0.1, false)
  part(group, cylinder(0.02, 0.2, 0.14, 4), paint(METAL, 0.5), 0, 1.77, 0).rotation.y = Math.PI / 4
  part(group, ball(0.03), paint(METAL, 0.5), 0, 1.86, 0, false)
  return group
}

function bench() {
  const group = new THREE.Group()
  const wood = paint(0xb07c4f, 0.8)
  for (let k = 0; k < 3; k++) part(group, rounded(0.92, 0.05, 0.11, 0.02), wood, 0, 0.4, -0.12 + k * 0.12)
  for (let k = 0; k < 2; k++) part(group, rounded(0.92, 0.1, 0.04, 0.02), wood, 0, 0.6 + k * 0.15, -0.2).rotation.x = -0.12
  for (const x of [-0.4, 0.4]) {
    part(group, rounded(0.06, 0.4, 0.06, 0.02), paint(0x5e3d22), x, 0.2, 0.12)
    part(group, rounded(0.06, 0.78, 0.06, 0.02), paint(0x5e3d22), x, 0.39, -0.2)
    part(group, rounded(0.06, 0.05, 0.38, 0.02), paint(0x5e3d22), x, 0.36, -0.03)
  }
  return group
}

function well() {
  const group = new THREE.Group()
  const ring: [number, number][] = [
    [0.27, 0],
    [0.4, 0],
    [0.42, 0.06],
    [0.4, 0.5],
    [0.43, 0.54],
    [0.4, 0.58],
    [0.27, 0.58],
    [0.27, 0],
  ]
  part(group, lathe('well-ring', ring, 40), paint(0xa9a49a, 0.95))
  part(group, cylinder(0.27, 0.27, 0.02, 32), paint(0x2f6f9a, 0.15), 0, 0.42, 0, false)
  for (const x of [-0.36, 0.36]) part(group, rounded(0.08, 1.15, 0.08, 0.02), paint(WOOD), x, 1.0, 0)
  part(group, cylinder(0.035, 0.035, 0.8, 10), paint(DARK_WOOD), 0, 1.25, 0).rotation.z = Math.PI / 2
  const top = new THREE.Group()
  top.position.y = 1.5
  for (const side of [-1, 1]) {
    const slab = part(top, rounded(1.0, 0.06, 0.5, 0.02), paint(0xb8553e, 0.7), 0, 0.14, side * 0.2)
    slab.rotation.x = side * 0.62
  }
  group.add(top)
  part(group, cylinder(0.008, 0.008, 0.45, 6), paint(0x8a7a5a), 0, 1.02, 0, false)
  const bucket: [number, number][] = [[0.001, 0], [0.07, 0], [0.09, 0.14], [0.085, 0.14], [0.065, 0.01], [0.001, 0.01]]
  part(group, lathe('bucket', bucket, 20), paint(0x7d5432), 0, 0.72, 0)
  return group
}

function built(key: string, glow: Glow) {
  if (key === 'fence') return picketFence()
  if (key === 'stepping_stone') return steppingStones()
  if (key === 'flower_bed') return flowerBed()
  if (key === 'signpost') return signpost()
  if (key === 'barrel') return barrel()
  if (key === 'lantern') return lantern(glow)
  if (key === 'bench') return bench()
  return well()
}

// A decoration built here in code, which stands only when its authored model could not be had. Every part but a
// stepping stone's casts a shadow, so the decoration draws once a material in each pass.
export function builtDecoration(key: string, glow: Glow): THREE.Object3D {
  const model = built(key, glow)
  model.traverse((part) => (part.castShadow = key !== 'stepping_stone'))
  return merged(model)
}
