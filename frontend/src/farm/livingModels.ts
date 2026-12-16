import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { cylinder, geo, lathe, paint, part, rounded } from './farmModels'

// The simplifier is a WebAssembly module; awaiting it here lets every bake below run synchronously.
await MeshoptSimplifier.ready

export const LIVING = ['bird_bath', 'wind_chime', 'trellis_arch', 'sundial', 'lamp_post', 'pond'] as const
export type LivingKey = (typeof LIVING)[number]
export const isLiving = (key: string): key is LivingKey => LIVING.some((living) => living === key)

// How a part moves in the living shader (`living.ts`), about its pivot.
export const MOVE = { still: 0, flutter: 1, hang: 2, stalk: 3, shadow: 4, throat: 5, wing: 6, scatter: 7, flame: 8, rock: 9 } as const

// Stand-ins that tell `bake` which layer a part belongs to; they are never drawn.
export const WATER = new THREE.MeshStandardMaterial()
export const GLASS = new THREE.MeshStandardMaterial()
const embers = new Map<number, THREE.MeshStandardMaterial>()
const fire = new WeakSet<THREE.Material>()
// A part of a fire, drawn in its own glowing layer; unlike glass, each keeps its colour.
export function ember(color: number) {
  let found = embers.get(color)
  if (!found) {
    found = new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
    embers.set(color, found)
    fire.add(found)
  }
  return found
}

export interface Baked {
  solid: THREE.BufferGeometry
  detail: THREE.BufferGeometry | null
  shadow: THREE.BufferGeometry
  water: THREE.BufferGeometry | null
  glass: THREE.BufferGeometry | null
  ember: THREE.BufferGeometry | null
  pool: THREE.BufferGeometry | null
  height: number
}

export const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

// The pivot is in the part's own space, or in the model's when `inModel` is set.
export function moving<T extends THREE.Object3D>(mesh: T, code: number, pivot = new THREE.Vector3(), inModel = false) {
  mesh.userData.move = { code, pivot, inModel }
  return mesh
}

// How far, in model units, simplifying may move a part's surface: under a pixel in the closest shop close-up.
export const SLIM_ERROR = 0.0015

// A part's shape in model space with the triangles it does not need collapsed away: edges fold only while the surface
// moves less than SLIM_ERROR and the normals barely turn, so silhouettes, creases and shading stay as built.
function slimmed(source: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const shape = new THREE.BufferGeometry()
  shape.setAttribute('position', source.getAttribute('position').clone())
  shape.setAttribute('normal', source.getAttribute('normal').clone())
  if (source.index) shape.setIndex(source.index.clone())
  shape.applyMatrix4(matrix)
  const merged = mergeVertices(shape, 1e-5)
  const positions = Float32Array.from(merged.getAttribute('position').array)
  const normals = Float32Array.from(merged.getAttribute('normal').array)
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(merged.index?.array ?? []),
    positions,
    3,
    normals,
    3,
    [0.5, 0.5, 0.5],
    null,
    0,
    SLIM_ERROR,
    ['ErrorAbsolute'],
  )
  const [remap, count] = MeshoptSimplifier.compactMesh(kept)
  const outPositions = new Float32Array(count * 3)
  const outNormals = new Float32Array(count * 3)
  remap.forEach((to, from) => {
    if (to >= count) return
    outPositions.set(positions.subarray(from * 3, from * 3 + 3), to * 3)
    outNormals.set(normals.subarray(from * 3, from * 3 + 3), to * 3)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(outPositions, 3))
  geometry.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3))
  geometry.setIndex(new THREE.BufferAttribute(kept, 1))
  return geometry
}

// How far the shape that casts a decoration's shadow may stray from it: well under a texel of the farm's shadow map.
export const SHADOW_ERROR = 0.01

// The solid layer welded into one surface and simplified much further, positions only: it draws into the shadow map
// in the solid layer's place. Like the solid layer's own shadow before it, it ignores the shader's motion.
function silhouette(solid: THREE.BufferGeometry) {
  const shape = new THREE.BufferGeometry().setAttribute('position', solid.getAttribute('position'))
  shape.setIndex(solid.index)
  const merged = mergeVertices(shape, 1e-4)
  const positions = Float32Array.from(merged.getAttribute('position').array)
  const [kept] = MeshoptSimplifier.simplify(Uint32Array.from(merged.index?.array ?? []), positions, 3, 0, SHADOW_ERROR, ['ErrorAbsolute'])
  const [remap, count] = MeshoptSimplifier.compactMesh(kept)
  const outPositions = new Float32Array(count * 3)
  remap.forEach((to, from) => {
    if (to < count) outPositions.set(positions.subarray(from * 3, from * 3 + 3), to * 3)
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(outPositions, 3))
  geometry.setIndex(new THREE.BufferAttribute(kept, 1))
  return geometry
}

// One geometry per layer: positions and normals in model space, plus each part's colour and roughness, how it moves
// (its pivot in model space and a MOVE code) and the decoration's foot, so a whole decoration draws with one material
// per layer. Parts made not to cast a shadow, the small leaves, petals and seeds, go in a layer of their own that the
// shadow pass skips.
export function bake(model: THREE.Group, pool: THREE.BufferGeometry | null = null): Baked {
  model.updateMatrixWorld(true)
  const layers = {
    solid: [] as THREE.BufferGeometry[],
    detail: [] as THREE.BufferGeometry[],
    water: [] as THREE.BufferGeometry[],
    glass: [] as THREE.BufferGeometry[],
    ember: [] as THREE.BufferGeometry[],
  }
  const pivot = new THREE.Vector3()
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshStandardMaterial)) return
    const geometry = slimmed(child.geometry, child.matrixWorld)
    const { count } = geometry.getAttribute('position')
    const { color, roughness } = child.material
    const move = child.userData.move ?? { code: MOVE.still, pivot: new THREE.Vector3(), inModel: false }
    pivot.copy(move.pivot)
    if (!move.inModel) pivot.applyMatrix4(child.matrixWorld)
    const colors = new Float32Array(count * 3)
    const rough = new Float32Array(count).fill(roughness)
    const moves = new Float32Array(count * 4)
    const position = geometry.getAttribute('position')
    for (let i = 0; i < count; i++) {
      const x = position.getX(i)
      const y = position.getY(i)
      const z = position.getZ(i)
      const weathered = 1 + 0.07 * Math.sin(x * 37 + y * 23) * Math.sin(z * 41 - y * 17) + 0.04 * Math.sin(y * 90 + x * 13)
      colors.set([color.r * weathered, color.g * weathered, color.b * weathered], i * 3)
      moves.set([pivot.x, pivot.y, pivot.z, move.code], i * 4)
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.setAttribute('aRough', new THREE.BufferAttribute(rough, 1))
    geometry.setAttribute('aMove', new THREE.BufferAttribute(moves, 4))
    geometry.setAttribute('aFoot', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    const layer =
      child.material === WATER
        ? 'water'
        : child.material === GLASS
          ? 'glass'
          : fire.has(child.material)
            ? 'ember'
            : child.castShadow
              ? 'solid'
              : 'detail'
    layers[layer].push(geometry)
  })
  const join = (list: THREE.BufferGeometry[]) => (list.length ? mergeGeometries(list) : null)
  const solid = mergeGeometries(layers.solid)
  const detail = join(layers.detail)
  solid.computeBoundingBox()
  detail?.computeBoundingBox()
  return {
    solid,
    detail,
    shadow: silhouette(solid),
    water: join(layers.water),
    glass: join(layers.glass),
    ember: join(layers.ember),
    pool,
    height: Math.max(solid.boundingBox?.max.y ?? 0, detail?.boundingBox?.max.y ?? 0),
  }
}

// Low-poly shapes for the many small parts, so a whole decoration stays a few thousand triangles.
export const bead = (r: number) => geo(`living-bead-${r}`, () => new THREE.SphereGeometry(r, 10, 7))
export const blob = () => bead(1)
export const bar = (w: number, h: number, d: number) => geo(`living-bar-${w}-${h}-${d}`, () => new THREE.BoxGeometry(w, h, d))

const STONE = 0xa39a88
const MOSS = 0x5a6a3c
export const LEAVES = [0x3f6b35, 0x4d7d3c, 0x5b8a45, 0x37602f]

export function moss(parent: THREE.Object3D, x: number, y: number, z: number, size: number) {
  part(parent, blob(), paint(MOSS, 1), x, y, z, false).scale.set(size * 1.4, size * 0.35, size)
}

function birdBath() {
  const group = new THREE.Group()
  const stone = paint(STONE, 0.95)
  const foot: [number, number][] = [[0.001, 0], [0.25, 0], [0.26, 0.03], [0.22, 0.07], [0.15, 0.1], [0.11, 0.13], [0.001, 0.13]]
  part(group, lathe('bath-foot', foot), stone)
  const stem: [number, number][] = [
    [0.001, 0.12], [0.085, 0.12], [0.072, 0.2], [0.062, 0.32], [0.078, 0.42], [0.094, 0.5], [0.072, 0.58], [0.09, 0.62], [0.001, 0.62],
  ]
  part(group, lathe('bath-stem', stem, 28), stone)
  const basin: [number, number][] = [
    [0.001, 0.6], [0.12, 0.6], [0.25, 0.64], [0.34, 0.7], [0.378, 0.75], [0.384, 0.773], [0.37, 0.789], [0.345, 0.786],
    [0.33, 0.762], [0.28, 0.732], [0.15, 0.716], [0.001, 0.712],
  ]
  part(group, lathe('bath-basin', basin, 40), stone)
  part(group, cylinder(0.312, 0.312, 0.004, 40), WATER, 0, 0.747, 0, false)
  moss(group, 0.2, 0.025, -0.1, 0.045)
  moss(group, -0.3, 0.74, -0.18, 0.035)
  return bake(group)
}

// Where the chime hangs from the end of its hook, in model space.
export const CHIME = { x: 0.36, y: 1.86 }

const sail = () =>
  geo('chime-sail', () => {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.bezierCurveTo(0.1, -0.03, 0.11, -0.17, 0, -0.28)
    shape.bezierCurveTo(-0.11, -0.17, -0.1, -0.03, 0, 0)
    return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.006)
  })

// A shepherd's hook in black iron with a chime hung from its tip: a turned wooden crown, six brass tubes round a
// striker, and a leaf-shaped sail below that catches the wind. The whole chime swings from the hook as one.
function windChime() {
  const group = new THREE.Group()
  const iron = paint(0x2e3236, 0.45)
  const wood = paint(0x7a5232, 0.7)
  const cord = paint(0x3a3430, 0.9)
  const brass = paint(0xd2b26e, 0.28)
  const { x, y: hook } = CHIME
  part(group, cylinder(0.08, 0.11, 0.06, 16), paint(0xa59d90, 0.95), 0, 0.03, 0)
  part(group, cylinder(0.02, 0.026, hook - 0.06, 10), iron, 0, 0.06 + (hook - 0.06) / 2, 0)
  part(group, geo('chime-hook', () => new THREE.TorusGeometry(x / 2, 0.02, 8, 24, Math.PI)), iron, x / 2, hook, 0)
  part(group, bead(0.03), iron, x, hook - 0.01, 0)
  const swinging = (mesh: THREE.Mesh) => moving(mesh, MOVE.hang, new THREE.Vector3(x, hook, 0), true)
  const crown = hook - 0.14
  swinging(part(group, cylinder(0.006, 0.006, 0.12, 4), cord, x, hook - 0.07, 0, false))
  swinging(part(group, lathe('chime-crown', [[0.001, 0], [0.13, 0], [0.13, 0.025], [0.07, 0.05], [0.02, 0.07], [0.001, 0.07]], 24), wood, x, crown - 0.03, 0))
  const top = crown - 0.035
  ;[0.52, 0.47, 0.43, 0.39, 0.35, 0.31].forEach((length, i) => {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const tx = x + Math.cos(a) * 0.095
    const tz = Math.sin(a) * 0.095
    swinging(part(group, cylinder(0.004, 0.004, 0.04, 4), cord, tx, top - 0.02, tz, false))
    swinging(part(group, cylinder(0.018, 0.018, length, 12), brass, tx, top - 0.04 - length / 2, tz))
  })
  swinging(part(group, cylinder(0.005, 0.005, 0.6, 4), cord, x, top - 0.3, 0, false))
  swinging(part(group, cylinder(0.05, 0.05, 0.016, 20), wood, x, top - 0.3, 0))
  swinging(part(group, sail(), paint(0xc4774c, 0.7), x, top - 0.6, 0))
  return bake(group)
}

const leafGeometry = () =>
  geo('vine-leaf', () => new THREE.SphereGeometry(1, 7, 5).scale(0.05, 0.011, 0.07).translate(0, 0, 0.055))

function blossom(parent: THREE.Object3D, at: THREE.Vector3, color: number, random: () => number) {
  const group = new THREE.Group()
  group.position.copy(at)
  group.rotation.set(random() * 0.8 - 0.4, random() * Math.PI * 2, random() * 0.8 - 0.4)
  parent.add(group)
  for (let k = 0; k < 5; k++) {
    const petal = part(group, blob(), paint(color, 0.7), 0, 0, 0, false)
    const a = (k / 5) * Math.PI * 2
    petal.position.set(Math.cos(a) * 0.028, 0, Math.sin(a) * 0.028)
    petal.rotation.y = -a
    petal.scale.set(0.03, 0.006, 0.016)
    moving(petal, MOVE.flutter, at, true)
  }
  moving(part(group, bead(0.012), paint(0xe2c25a, 0.6), 0, 0.004, 0, false), MOVE.flutter, at, true)
}

function vine(parent: THREE.Object3D, key: string, points: THREE.Vector3[], leaves: number, random: () => number) {
  const curve = new THREE.CatmullRomCurve3(points)
  part(parent, geo(`vine-${key}`, () => new THREE.TubeGeometry(curve, 64, 0.008, 4)), paint(0x55542f, 0.9), 0, 0, 0, false)
  for (let i = 0; i < leaves; i++) {
    const at = curve.getPoint((i + random() * 0.6) / leaves)
    const leaf = part(parent, leafGeometry(), paint(LEAVES[Math.floor(random() * LEAVES.length)], 0.75), at.x, at.y, at.z, false)
    leaf.rotation.set(random() * 1.2 - 0.3, random() * Math.PI * 2, random() * 0.6 - 0.3)
    leaf.scale.setScalar(0.75 + random() * 0.5)
    moving(leaf, MOVE.flutter)
  }
}

const ARCH = 1.75

function trellisArch() {
  const group = new THREE.Group()
  const wood = paint(0x7f6c58, 0.85)
  const random = rng(21)
  for (const side of [-1, 1]) {
    for (const z of [-0.16, 0.16]) part(group, rounded(0.06, 1.76, 0.06, 0.015), wood, side * 0.42, 0.88, z)
    part(group, bar(0.025, 1.7, 0.025), wood, side * 0.42, 0.86, 0)
    for (let k = 0; k < 6; k++) part(group, bar(0.035, 0.03, 0.36), wood, side * 0.42, 0.24 + k * 0.28, 0)
  }
  const band = (radius: number) => geo(`arch-${radius}`, () => new THREE.TorusGeometry(radius, 0.026, 8, 32, Math.PI))
  for (const z of [-0.16, 0.16]) part(group, band(0.42), wood, 0, ARCH, z)
  part(group, band(0.34), wood, 0, ARCH, 0)
  for (let k = 1; k < 8; k++) {
    const a = (k / 8) * Math.PI
    const slat = part(group, bar(0.03, 0.03, 0.38), wood, Math.cos(a) * 0.42, ARCH + Math.sin(a) * 0.42, 0)
    slat.rotation.z = a
  }
  for (const side of [-1, 1]) {
    const rise = Array.from({ length: 10 }, (_, k) => {
      const y = 0.04 + k * 0.195
      return new THREE.Vector3(side * (0.42 + 0.04 * Math.sin(k * 1.7)), y, 0.15 * Math.sin(k * 1.3 + side))
    })
    const over = Array.from({ length: 6 }, (_, k) => {
      const a = (side > 0 ? 0 : Math.PI) + side * (k + 1) * 0.27
      return new THREE.Vector3(Math.cos(a) * 0.44, ARCH + Math.sin(a) * 0.44, 0.1 * Math.sin(k * 2.1 + side))
    })
    vine(group, `arch-${side}`, [...rise, ...over], 70, random)
  }
  const blooms = [
    [-0.43, 0.8, 0.1], [-0.4, 1.4, -0.12], [-0.3, 2.07, 0.08], [0.05, 2.18, -0.06], [0.33, 2.03, 0.1],
    [0.44, 1.25, -0.1], [0.41, 0.5, 0.13], [-0.44, 0.35, -0.08],
  ]
  blooms.forEach(([x, y, z], i) => blossom(group, new THREE.Vector3(x, y, z), i % 3 ? 0xf1e8f4 : 0xc9b3e0, random))
  return bake(group)
}

function gnomon() {
  return geo('gnomon', () => {
    const shape = new THREE.Shape()
    shape.moveTo(-0.11, 0)
    shape.lineTo(0.11, 0)
    shape.lineTo(0.11, 0.15)
    shape.closePath()
    return new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-0.006, 0, 0)
  })
}

// A thin triangle pointing along +z from its pivot, a unit long; the living shader turns and stretches it with the sun.
export const wedge = () =>
  geo('dial-shadow', () => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0.032, 0, 0, -0.032, 0, 0, 0, 0, 1], 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
    return geometry
  })

export const DIAL = { top: 0.7565, gnomon: 0.15, radius: 0.155, bronze: 0x8a6a42 }

function sundial() {
  const group = new THREE.Group()
  const stone = paint(STONE, 0.95)
  const bronze = paint(DIAL.bronze, 0.45)
  part(group, rounded(0.52, 0.08, 0.52, 0.02), stone, 0, 0.04, 0)
  part(group, rounded(0.4, 0.06, 0.4, 0.02), stone, 0, 0.11, 0)
  const column: [number, number][] = [
    [0.001, 0.14], [0.13, 0.14], [0.12, 0.18], [0.094, 0.22], [0.086, 0.36], [0.09, 0.5], [0.1, 0.6], [0.13, 0.66], [0.15, 0.7],
    [0.001, 0.7],
  ]
  part(group, lathe('dial-column', column, 28), stone)
  part(group, cylinder(0.2, 0.19, 0.04, 32), stone, 0, 0.72, 0)
  part(group, cylinder(0.17, 0.17, 0.015, 40), bronze, 0, 0.7475, 0)
  part(group, geo('dial-ring', () => new THREE.TorusGeometry(0.168, 0.006, 6, 40).rotateX(Math.PI / 2)), bronze, 0, 0.755, 0)
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    const mark = part(group, bar(0.008, 0.003, k % 3 ? 0.022 : 0.034), paint(0x4a3a26, 0.6), 0, 0.7555, 0, false)
    mark.position.x = Math.sin(a) * 0.135
    mark.position.z = Math.cos(a) * 0.135
    mark.rotation.y = a
  }
  part(group, gnomon(), bronze, 0, 0.755, 0)
  moving(part(group, wedge(), bronze, 0, DIAL.top, 0, false), MOVE.shadow)
  moss(group, 0.22, 0.08, 0.2, 0.04)
  moss(group, -0.2, 0.13, 0.14, 0.03)
  return bake(group)
}

const POOL_RADIUS = 1.6

export function lightPool() {
  const geometry = new THREE.CircleGeometry(POOL_RADIUS, 40, 0, Math.PI * 2).rotateX(-Math.PI / 2).translate(0, 0.04, 0)
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const warm = new THREE.Color(0xff9a45)
  for (let i = 0; i < position.count; i++) {
    const k = Math.max(0, 1 - Math.hypot(position.getX(i), position.getZ(i)) / POOL_RADIUS) ** 2.4 * 0.34
    colors.set([warm.r * k, warm.g * k, warm.b * k], i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

function lampPost() {
  const group = new THREE.Group()
  const iron = paint(0x2e3236, 0.45)
  part(group, cylinder(0.17, 0.2, 0.08, 20), paint(0xa59d90, 0.95), 0, 0.04, 0)
  const base: [number, number][] = [
    [0.001, 0.08], [0.12, 0.08], [0.12, 0.12], [0.085, 0.16], [0.068, 0.3], [0.05, 0.36], [0.001, 0.36],
  ]
  part(group, lathe('lamp-base', base, 20), iron)
  part(group, cylinder(0.03, 0.038, 1.75, 12), iron, 0, 1.235, 0)
  for (const y of [0.4, 2.08]) part(group, cylinder(0.05, 0.05, 0.03, 16), iron, 0, y, 0)
  part(group, rounded(0.36, 0.024, 0.024, 0.01), iron, 0, 1.86, 0)
  for (const x of [-0.18, 0.18]) part(group, bead(0.02), iron, x, 1.86, 0)
  const square = (top: number, bottom: number, h: number, key: string) =>
    geo(key, () => {
      const solid = new THREE.CylinderGeometry(top, bottom, h, 4).rotateY(Math.PI / 4).toNonIndexed()
      solid.computeVertexNormals()
      return solid
    })
  part(group, square(0.07, 0.05, 0.04, 'lamp-seat'), iron, 0, 2.13, 0)
  part(group, square(0.12, 0.085, 0.26, 'lamp-glass'), GLASS, 0, 2.28, 0, false)
  const lean = Math.atan2(0.035, 0.26) / Math.SQRT2
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const strut = part(group, bar(0.016, 0.27, 0.016), iron, (sx * 0.1) / Math.SQRT2, 2.28, (sz * 0.1) / Math.SQRT2, false)
    strut.rotation.set(sz * lean, 0, -sx * lean)
  }
  part(group, square(0.13, 0.13, 0.025, 'lamp-rim'), iron, 0, 2.42, 0)
  part(group, square(0.02, 0.17, 0.12, 'lamp-cap'), iron, 0, 2.49, 0)
  part(group, bead(0.028), iron, 0, 2.57, 0)
  return bake(group, lightPool())
}

const pondEdge = (a: number) => 0.72 + 0.08 * Math.sin(2 * a + 0.6) + 0.05 * Math.sin(3 * a + 1.9)

function outline(scale: number) {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2
    return new THREE.Vector2(Math.cos(a) * pondEdge(a) * scale, Math.sin(a) * pondEdge(a) * scale)
  })
}

export function lilyPad(parent: THREE.Object3D, x: number, z: number, r: number, turn: number, color: number, y = 0.04) {
  const shape = geo('lily-pad', () => new THREE.CircleGeometry(1, 24, 0.3, Math.PI * 2 - 0.3).rotateX(-Math.PI / 2))
  const pad = part(parent, shape, paint(color, 0.6), x, y, z, false)
  pad.scale.setScalar(r)
  pad.rotation.y = turn
}

function waterLily(parent: THREE.Object3D, x: number, z: number) {
  for (const [count, reach, rise, size] of [[8, 0.03, 0.5, 1], [6, 0.018, 0.95, 0.75]]) {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + rise
      const holder = new THREE.Group()
      holder.position.set(x, 0.05, z)
      holder.rotation.y = -a
      parent.add(holder)
      const petal = part(holder, blob(), paint(0xf4e2e8, 0.6), reach, 0.006, 0, false)
      petal.scale.set(0.036 * size, 0.01 * size, 0.016 * size)
      petal.rotation.z = rise
    }
  }
  part(parent, bead(0.012), paint(0xe6c048, 0.6), x, 0.062, z, false)
}

function frog(parent: THREE.Object3D, x: number, z: number, turn: number) {
  const group = new THREE.Group()
  group.position.set(x, 0.042, z)
  group.rotation.y = turn
  parent.add(group)
  const skin = paint(0x667a38, 0.55)
  const lump = (color: THREE.Material, px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
    const mesh = part(group, blob(), color, px, py, pz)
    mesh.scale.set(sx, sy, sz)
    return mesh
  }
  lump(skin, 0, 0.028, -0.005, 0.042, 0.03, 0.055)
  lump(paint(0xb9b27a, 0.7), 0, 0.02, 0.008, 0.036, 0.022, 0.045)
  lump(skin, 0, 0.042, 0.04, 0.034, 0.022, 0.03)
  for (const side of [-1, 1]) {
    lump(skin, side * 0.04, 0.014, -0.025, 0.02, 0.014, 0.04).rotation.y = side * 0.4
    lump(skin, side * 0.028, 0.01, 0.045, 0.01, 0.014, 0.012)
    part(group, bead(0.012), paint(0xc4a33e, 0.3), side * 0.018, 0.06, 0.045, false)
    part(group, bead(0.0065), paint(0x1c1a17, 0.2), side * 0.02, 0.062, 0.055, false)
  }
  moving(part(group, bead(0.016), paint(0xd8cf9a, 0.6), 0, 0.024, 0.058, false), MOVE.throat)
}

export const FROG = { x: 0.3, z: 0.28 }
const pebble = () => geo('pond-stone', () => new THREE.SphereGeometry(1, 12, 8))
const reed = () => geo('reed', () => new THREE.ConeGeometry(0.016, 1, 5).translate(0, 0.5, 0))
const cattail = () => geo('cattail', () => new THREE.CapsuleGeometry(0.018, 0.09, 3, 8))

function pond() {
  const group = new THREE.Group()
  const random = rng(7)
  const shape = new THREE.Shape(outline(1))
  part(group, geo('pond-water', () => new THREE.ShapeGeometry(shape, 4).rotateX(-Math.PI / 2)), WATER, 0, 0.035, 0, false)
  const bank = new THREE.Shape(outline(1.14))
  bank.holes.push(new THREE.Path(outline(0.97).reverse()))
  part(group, geo('pond-bank', () => new THREE.ShapeGeometry(bank, 4).rotateX(-Math.PI / 2)), paint(0x5e4c38, 1), 0, 0.03, 0, false)
  const greys = [0x9a9386, 0xaaa294, 0x878074, 0xb2ab9c, 0x908a7c]
  for (let i = 0; i < 30; i++) {
    const a = ((i + random() * 0.5) / 30) * Math.PI * 2
    const r = pondEdge(a) * (1.04 + random() * 0.06)
    const size = 0.07 + random() * 0.07
    const stone = part(group, pebble(), paint(greys[i % greys.length], 0.95), Math.cos(a) * r, size * 0.2, -Math.sin(a) * r)
    stone.scale.set(size * (1.1 + random() * 0.4), size * (0.45 + random() * 0.2), size)
    stone.rotation.y = random() * Math.PI
    if (random() < 0.3) moss(group, Math.cos(a) * r * 1.08, size * 0.3, -Math.sin(a) * r * 1.08, 0.035)
  }
  lilyPad(group, -0.28, 0.12, 0.12, 0.4, 0x4b7a3a)
  lilyPad(group, 0.18, -0.3, 0.1, 2.2, 0x5a8a44)
  lilyPad(group, FROG.x, FROG.z, 0.13, 4.1, 0x4f803d)
  lilyPad(group, -0.05, -0.08, 0.085, 1.1, 0x5a8a44)
  lilyPad(group, -0.12, 0.38, 0.09, 5.3, 0x4b7a3a)
  waterLily(group, -0.28, 0.12)
  for (let i = 0; i < 11; i++) {
    const a = 2.1 + (i / 11) * 0.9
    const r = pondEdge(a) * (0.86 + random() * 0.12)
    const blade = part(group, reed(), paint(LEAVES[i % 4], 0.8), Math.cos(a) * r, 0.03, -Math.sin(a) * r)
    blade.scale.set(1, 0.4 + random() * 0.38, 1)
    blade.rotation.set(random() * 0.3 - 0.15, 0, random() * 0.3 - 0.15)
    moving(blade, MOVE.stalk)
  }
  for (const [a, h] of [[2.45, 0.78], [2.75, 0.66]]) {
    const r = pondEdge(a) * 0.93
    const x = Math.cos(a) * r
    const z = -Math.sin(a) * r
    const base = new THREE.Vector3(0, -h / 2, 0)
    moving(part(group, cylinder(0.005, 0.006, h, 5), paint(0x5c6b35, 0.8), x, 0.03 + h / 2, z), MOVE.stalk, base)
    const head = part(group, cattail(), paint(0x6b4a2e, 0.9), x, 0.03 + h - 0.04, z)
    moving(head, MOVE.stalk, new THREE.Vector3(0, -h + 0.04, 0))
  }
  frog(group, FROG.x, FROG.z, -0.5)
  return bake(group)
}

let bird: THREE.BufferGeometry | null = null

// A small garden bird standing at the origin and facing +z, its wings folded until the shader opens them. Built once.
export function birdGeometry() {
  bird ??= buildBird()
  return bird
}

function buildBird() {
  const group = new THREE.Group()
  group.scale.setScalar(1.5)
  const lump = (color: number, roughness: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const mesh = part(group, blob(), paint(color, roughness), x, y, z)
    mesh.scale.set(sx, sy, sz)
    return mesh
  }
  lump(0x7a5a3c, 0.8, 0, 0.05, 0, 0.038, 0.036, 0.058)
  lump(0xd9c3a0, 0.85, 0, 0.043, 0.02, 0.032, 0.03, 0.04)
  lump(0x5f4632, 0.8, 0, 0.083, 0.048, 0.029, 0.028, 0.03)
  lump(0xd9c3a0, 0.85, 0, 0.074, 0.06, 0.02, 0.016, 0.018)
  const beak = part(group, cylinder(0, 0.008, 0.022, 6), paint(0x3a2f28, 0.5), 0, 0.08, 0.083)
  beak.rotation.x = Math.PI / 2
  for (const side of [-1, 1]) {
    part(group, bead(0.006), paint(0x111111, 0.2), side * 0.021, 0.09, 0.064)
    const wing = lump(0x684a30, 0.8, side * 0.036, 0.06, -0.008, 0.012, 0.022, 0.05)
    moving(wing, MOVE.wing, new THREE.Vector3(-side, 0, 0))
    part(group, cylinder(0.003, 0.003, 0.03, 4), paint(0x4a3b30, 0.6), side * 0.012, 0.012, 0.005)
  }
  part(group, rounded(0.032, 0.006, 0.055, 0.003), paint(0x5f4632, 0.8), 0, 0.064, -0.072).rotation.x = -0.35
  return bake(group).solid
}

const builders: Record<LivingKey, () => Baked> = {
  bird_bath: birdBath,
  wind_chime: windChime,
  trellis_arch: trellisArch,
  sundial,
  lamp_post: lampPost,
  pond,
}
const built = new Map<LivingKey, Baked>()

// Built once per page and shared by every placement; nothing here is ever disposed.
export function livingModel(key: LivingKey) {
  let found = built.get(key)
  if (!found) {
    found = builders[key]()
    built.set(key, found)
  }
  return found
}
