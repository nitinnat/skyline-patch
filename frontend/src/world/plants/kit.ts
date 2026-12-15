import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clock, reducedMotion } from '../motion'
import { Bounded, hold, keep } from '../shared'

export type Rand = () => number

export function rng(seed: number): Rand {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export type Finish = 'matte' | 'waxy' | 'gloss' | 'petal'
const FINISHES: Record<Finish, number> = { matte: 0.8, waxy: 0.55, gloss: 0.3, petal: 0.65 }
export const swayAmp = { value: 0 }
const SWAY = `#include <begin_vertex>
float swayH = max(position.y, 0.0);
transformed.y *= uLift;
transformed.xz *= 1.0 - (uLift - 1.0) * 0.5;
transformed.z += uNod * swayH * swayH;
#ifdef USE_INSTANCING
vec3 swayRoot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
vec3 swayRoot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
float swayPhase = swayRoot.x * 1.7 + swayRoot.z * 1.3;
float swayBend = uSwayAmp * uSwayGain * swayH * swayH;
transformed.x += swayBend * (sin(uSwayTime * 1.7 + swayPhase) * 0.7 + sin(uSwayTime * 2.9 + swayPhase * 1.3) * 0.3);
transformed.z += swayBend * sin(uSwayTime * 1.3 + swayPhase + 1.7) * 0.5;`

export function setWind(mph?: number | null) {
  swayAmp.value = reducedMotion() ? 0 : 0.02 * (0.6 + Math.min(mph ?? 5, 40) / 12)
}
setWind()

export const windStrength = () => swayAmp.value / 0.02

// A plant's own pose on top of the wind: how much harder it sways, how far it stretches up and how far it nods.
export type Pose = { gain: { value: number }; lift: { value: number }; nod: { value: number } }
const still: Pose = { gain: { value: 1 }, lift: { value: 1 }, nod: { value: 0 } }

export function swaying(material: THREE.MeshStandardMaterial, pose = still) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = clock
    shader.uniforms.uSwayAmp = swayAmp
    shader.uniforms.uSwayGain = pose.gain
    shader.uniforms.uLift = pose.lift
    shader.uniforms.uNod = pose.nod
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uSwayTime;\nuniform float uSwayAmp;\nuniform float uSwayGain;\nuniform float uLift;\nuniform float uNod;',
      )
      .replace('#include <begin_vertex>', SWAY)
  }
  material.customProgramCacheKey = () => 'plant-sway'
  return material
}

function patched(material: THREE.MeshStandardMaterial, name: string, edit: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    edit(shader)
  }
  material.customProgramCacheKey = () => `${key}-${name}`
  return material
}

// Authored foliage carries normals that point out of the plant's mass, so either side of a leaf shades as part of one
// soft volume instead of the side facing away going dark.
const softened = (material: THREE.MeshStandardMaterial) =>
  patched(material, 'soft', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
    )
  })

// The atlas's leaf shapes are cut out in the shader rather than with `alphaTest`, which the shadow pass would copy
// onto the farm's outline twins: they carry no uvs, so every texel they sampled would be the atlas's clear corner. The
// cut is made at half the material's opacity, so a see-through copy keeps its leaves whole.
const cutout = (material: THREE.MeshStandardMaterial) =>
  patched(material, 'cutout', (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', 'if ( diffuseColor.a < 0.5 * opacity ) discard;')
  })

const materials = new Map<string, THREE.MeshStandardMaterial>()
type FinishOptions = { sway?: boolean; soft?: boolean; atlas?: THREE.Texture | null; sheltered?: boolean; buried?: boolean }
// `buried` takes snow as deep as a roof does, for a bed's crops lying low and close like the ground around them.
export function finishMaterial(
  finish: Finish,
  { sway = true, soft = false, atlas = null, sheltered = false, buried = false }: FinishOptions = {},
) {
  const key = `${finish}${sway ? '-sway' : ''}${soft ? '-soft' : ''}${atlas ? `-${atlas.uuid}` : ''}${sheltered ? '-sheltered' : ''}${buried ? '-buried' : ''}`
  let found = materials.get(key)
  if (!found) {
    found = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: atlas && keep(atlas),
      roughness: FINISHES[finish],
      side: THREE.DoubleSide,
      envMapIntensity: finish === 'gloss' ? 1 : 0.6,
    })
    found.userData.finish = finish
    found.userData.soft = soft
    found.userData.sheltered = sheltered
    found.userData.buried = buried
    if (sway) swaying(found)
    if (soft) softened(found)
    if (atlas) cutout(found)
    materials.set(key, keep(found))
  }
  return found
}

function refinish(plant: THREE.Object3D, sway: boolean, sheltered: boolean) {
  plant.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.material.userData.finish)
      o.material = finishMaterial(o.material.userData.finish, { sway, soft: o.material.userData.soft, atlas: o.material.map, sheltered, buried: o.material.userData.buried })
  })
}

export const setPlantSway = (plant: THREE.Object3D, sway: boolean) => refinish(plant, sway, false)

// A plant under cover stands still, out of the wind and the snow.
export const shelterPlant = (plant: THREE.Object3D, sheltered: boolean) => refinish(plant, !sheltered, sheltered)

// A copy of a plant finish for one plant's reaction: a swaying finish keeps the wind and follows the pose.
export function posed(material: THREE.MeshStandardMaterial, pose: Pose) {
  const { finish, soft } = material.userData
  const copy = material.clone()
  if (material === finishMaterial(finish, { soft, atlas: material.map })) swaying(copy, pose)
  if (soft) softened(copy)
  return copy.map ? cutout(copy) : copy
}

const STRAW = new THREE.Color(0xb5a377)
const tmp = new THREE.Color()

export function paint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation) {
  const c = tmp.set(color)
  const count = geometry.attributes.position.count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) c.toArray(colors, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

interface Batch {
  positions: number[]
  normals: number[]
  colors: number[]
  indices: number[]
}

const vertex = new THREE.Vector3()
const normal = new THREE.Vector3()
const normalMatrix = new THREE.Matrix3()
const fill = new THREE.Color()

export class Builder {
  private batches = new Map<Finish, Batch>()
  constructor(private fade = 0) {}

  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, finish: Finish = 'matte', color?: THREE.ColorRepresentation) {
    let batch = this.batches.get(finish)
    if (!batch) this.batches.set(finish, (batch = { positions: [], normals: [], colors: [], indices: [] }))
    const source = geometry.attributes.normal ? geometry : geometry.clone()
    if (!source.attributes.normal) source.computeVertexNormals()
    const pos = source.attributes.position
    const nor = source.attributes.normal
    const col = color === undefined ? source.attributes.color : undefined
    fill.set(color ?? 0xffffff)
    normalMatrix.getNormalMatrix(matrix)
    const base = batch.positions.length / 3
    for (let i = 0; i < pos.count; i++) {
      vertex.fromBufferAttribute(pos, i).applyMatrix4(matrix)
      normal.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize()
      tmp.copy(col ? tmp.fromBufferAttribute(col, i) : fill)
      if (this.fade) tmp.lerp(STRAW, this.fade)
      batch.positions.push(vertex.x, vertex.y, vertex.z)
      batch.normals.push(normal.x, normal.y, normal.z)
      batch.colors.push(tmp.r, tmp.g, tmp.b)
    }
    const index = source.index
    if (index) for (let i = 0; i < index.count; i++) batch.indices.push(base + index.getX(i))
    else for (let i = 0; i < pos.count; i++) batch.indices.push(base + i)
  }

  geometries() {
    const out: [Finish, THREE.BufferGeometry][] = []
    for (const [finish, { positions, normals, colors, indices }] of this.batches) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
      g.setIndex(indices)
      out.push([finish, g])
    }
    return out
  }
}

export type Parts = [Finish, THREE.BufferGeometry][]

// How many looks a parts cache keeps beyond those drawn: a farm draws a few dozen at once, and the picker passes
// through hundreds.
export const KEPT_LOOKS = 128

// The parts plants are drawn with, by look: the recipes' and the authored models'. Each set is shared by every plant of
// its look, and freed once no plant draws it and KEPT_LOOKS others were used since.
export function partsCache() {
  const cache = new Bounded<Parts>(KEPT_LOOKS, (parts) => parts.forEach(([, geometry]) => geometry.dispose()))
  return (key: string, make: () => Parts) =>
    cache.get(key, () => {
      const parts = make()
      parts.forEach(([, geometry]) => keep(geometry))
      return parts
    })
}

// The parts come from a parts cache, so they are never a build's own; each mesh holds them until it is let go of.
export function meshes(parts: Parts, soft = false, atlas: THREE.Texture | null = null) {
  const group = new THREE.Group()
  for (const [finish, geometry] of parts) {
    const mesh = new THREE.Mesh(geometry, finishMaterial(finish, { soft, atlas }))
    hold(mesh, parts)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

const UP = new THREE.Vector3(0, 1, 0)
const xAxis = new THREE.Vector3()
const yAxis = new THREE.Vector3()
const zAxis = new THREE.Vector3()
const rollM = new THREE.Matrix4()
const scaleM = new THREE.Matrix4()

export const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)

export function orient(origin: THREE.Vector3, dir: THREE.Vector3, roll = 0, scale: number | THREE.Vector3 = 1, hint = UP) {
  zAxis.copy(dir).normalize()
  xAxis.crossVectors(hint, zAxis)
  if (xAxis.lengthSq() < 1e-6) xAxis.crossVectors(new THREE.Vector3(1, 0, 0.3), zAxis)
  xAxis.normalize()
  yAxis.crossVectors(zAxis, xAxis)
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis)
  m.multiply(rollM.makeRotationZ(roll))
  if (typeof scale === 'number') m.multiply(scaleM.makeScale(scale, scale, scale))
  else m.multiply(scaleM.makeScale(scale.x, scale.y, scale.z))
  m.setPosition(origin)
  return m
}

export function at(origin: THREE.Vector3, scale: number | THREE.Vector3 = 1, rotY = 0, tiltX = 0, tiltZ = 0) {
  const m = new THREE.Matrix4().compose(
    origin,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, rotY, tiltZ, 'YXZ')),
    typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale,
  )
  return m
}

export const dirFrom = (yaw: number, pitch: number) =>
  new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))

const shade = (hex: string | number, dl: number, ds = 0, dh = 0) => new THREE.Color(hex).offsetHSL(dh, ds, dl)

const cache = new Map<string, THREE.BufferGeometry>()
function memo(key: string, make: () => THREE.BufferGeometry) {
  let found = cache.get(key)
  if (!found) {
    found = keep(make())
    cache.set(key, found)
  }
  return found
}

export type Profile = 'ovate' | 'elliptic' | 'lance' | 'linear' | 'obovate' | 'round' | 'needle' | 'petal' | 'spoon' | 'sword'

const PROFILES: Record<Profile, (t: number) => number> = {
  ovate: (t) => Math.sin(Math.PI * t ** 0.72),
  elliptic: (t) => Math.sin(Math.PI * t) ** 0.85,
  lance: (t) => Math.sin(Math.PI * t ** 0.55) ** 1.1,
  linear: (t) => Math.min(1, t * 10) * Math.sqrt(Math.max(0, 1 - t ** 2.5)),
  obovate: (t) => Math.sin(Math.PI * t ** 1.45) ** 0.8,
  round: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)),
  needle: (t) => Math.min(1, t * 6) * (1 - t ** 3),
  petal: (t) => Math.sin(Math.PI * Math.min(1, t ** 1.2 * 0.92 + 0.04)) ** 0.7,
  spoon: (t) => Math.sin(Math.PI * t ** 1.8) ** 0.6,
  sword: (t) => Math.min(1, t * 5) * Math.sqrt(Math.max(0, 1 - t ** 6)),
}

export interface LeafSpec {
  color: string | number
  profile?: Profile
  aspect?: number
  teeth?: number
  tooth?: number
  fold?: number
  curl?: number
  cup?: number
  wave?: number
  waves?: number
  twist?: number
  stalk?: number
  vein?: number
  tip?: number
  edge?: string | number
  slits?: number
  segs?: [number, number]
}

export function leaf(spec: LeafSpec) {
  return memo(`leaf${JSON.stringify(spec)}`, () => {
    const {
      profile = 'ovate',
      aspect = 0.5,
      teeth = 0,
      tooth = 0.18,
      fold = 0.15,
      curl = 0.15,
      cup = 0,
      wave = 0,
      waves = 5,
      twist = 0,
      stalk = 0,
      vein = 0.12,
      tip = 0.05,
      slits = 0,
      segs = [14, 6],
    } = spec
    const [n, m] = segs
    const shape = PROFILES[profile]
    const base = new THREE.Color(spec.color)
    const tipColor = shade(spec.color, tip, -0.05)
    const veinColor = shade(spec.color, vein, -0.15)
    const edgeColor = spec.edge === undefined ? null : new THREE.Color(spec.edge)
    const positions: number[] = []
    const colors: number[] = []
    const c = new THREE.Color()
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const blade = stalk ? Math.max(0, (t - stalk) / (1 - stalk)) : t
      let w = t < stalk ? 0.035 : shape(blade)
      if (teeth && blade > 0.04 && blade < 0.97) w *= 1 - tooth * ((blade * teeth) % 1)
      w *= aspect / 2
      for (let j = 0; j <= m; j++) {
        const u = (j / m) * 2 - 1
        const x = u * w
        let y = fold * Math.abs(x) + cup * (aspect ? (x / (aspect / 2)) ** 2 : 0) * aspect - curl * t * t
        if (wave) y += wave * Math.sin(t * waves * Math.PI * 2) * Math.abs(u) * aspect
        const a = twist * t
        positions.push(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), t)
        c.copy(base).lerp(tipColor, t)
        if (t < stalk) c.copy(veinColor)
        else c.lerp(veinColor, Math.max(0, 1 - Math.abs(u) * m * 0.5) * (1 - blade * 0.6))
        if (edgeColor) c.lerp(edgeColor, Math.max(0, Math.abs(u) - 0.6) * 2.5)
        colors.push(c.r, c.g, c.b)
      }
    }
    const index: number[] = []
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        if (slits) {
          const t = (i + 0.5) / n
          const u = Math.abs(((j + 0.5) / m) * 2 - 1)
          const phase = ((t - 0.12 - (u - 0.3) * 0.25) * slits) % 1
          if (u > 0.32 && t > 0.1 && t < 0.92 && phase > 0 && phase < 0.16) continue
        }
        const a = i * (m + 1) + j
        const b = a + m + 1
        index.push(a, b, a + 1, b, b + 1, a + 1)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  })
}

export type Outline = 'heart' | 'round' | 'palmate' | 'kidney' | 'scallop' | 'split'

export interface PalmSpec {
  color: string | number
  outline: Outline
  aspect?: number
  lobes?: number
  depth?: number
  cup?: number
  curl?: number
  fold?: number
  vein?: number
  slits?: number
  holes?: boolean
  segs?: [number, number]
}

const OUTLINES: Record<Outline, { sweep: number; r: (a: number, s: PalmSpec) => number }> = {
  heart: { sweep: 0.93 * Math.PI, r: (a) => 0.34 + 0.66 * Math.cos(a / 2) ** 3.2 + 0.12 * Math.exp(-(a * a) / 0.03) },
  round: { sweep: 0.92 * Math.PI, r: (a) => 0.5 + 0.5 * Math.cos(a / 2) ** 0.8 },
  kidney: { sweep: 0.9 * Math.PI, r: (a) => 0.75 + 0.25 * Math.cos(a) },
  scallop: {
    sweep: 0.9 * Math.PI,
    r: (a, s) => (0.7 + 0.3 * Math.cos(a / 2)) * (1 - (s.depth ?? 0.08) * Math.abs(Math.sin(((s.lobes ?? 7) * a) / 2))),
  },
  palmate: {
    sweep: 0.82 * Math.PI,
    r: (a, s) => {
      const lobes = s.lobes ?? 5
      const k = Math.cos(((lobes - 1) / 2) * (Math.PI / (0.82 * Math.PI)) * a) ** 2
      return (1 - 0.35 * Math.abs(a) / Math.PI) * (1 - (s.depth ?? 0.4) * (1 - k))
    },
  },
  split: { sweep: 0.9 * Math.PI, r: (a) => 0.38 + 0.62 * Math.cos(a / 2) ** 2.2 + 0.05 * Math.exp(-(a * a) / 0.03) },
}

export function palmLeaf(spec: PalmSpec) {
  return memo(`palm${JSON.stringify(spec)}`, () => {
    const { outline, aspect = 1, cup = 0.1, curl = 0.15, fold = 0.05, vein = 0.12, slits = 0, holes = false, segs = [10, 28] } = spec
    const [n, m] = segs
    const { sweep, r } = OUTLINES[outline]
    const base = new THREE.Color(spec.color)
    const veinColor = shade(spec.color, vein, -0.15)
    const positions: number[] = []
    const colors: number[] = []
    const c = new THREE.Color()
    for (let i = 0; i <= n; i++) {
      const s = i / n
      for (let j = 0; j <= m; j++) {
        const a = ((j / m) * 2 - 1) * sweep
        const radius = r(a, spec) * s
        const x = Math.sin(a) * radius * aspect
        const z = Math.cos(a) * radius
        const y = cup * (x * x + Math.min(0, z) ** 2) + fold * Math.abs(x) - curl * Math.max(0, z) ** 2
        positions.push(x, y, z + 0.0)
        const toVein = Math.min(...Array.from({ length: 5 }, (_, k) => Math.abs(a - ((k - 2) / 2) * sweep * 0.7)))
        c.copy(base).lerp(veinColor, Math.max(0, 1 - toVein * 6) * 0.8 * (1 - s * 0.5))
        colors.push(c.r, c.g, c.b)
      }
    }
    const index: number[] = []
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const s = (i + 0.5) / n
        const a = (((j + 0.5) / m) * 2 - 1) * sweep
        if (slits && s > 0.42) {
          const phase = ((a / sweep + 1) * 0.5 * slits + 0.5) % 1
          if (Math.abs(a) > 0.15 && phase < 0.22) continue
        }
        if (holes && s > 0.28 && s < 0.4) {
          const phase = ((a / sweep + 1) * 0.5 * (slits || 6)) % 1
          if (Math.abs(a) > 0.3 && phase > 0.45 && phase < 0.62) continue
        }
        const p = i * (m + 1) + j
        const q = p + m + 1
        index.push(p, q, p + 1, q, q + 1, p + 1)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  })
}

export function revolve(
  key: string,
  profile: (t: number) => [number, number],
  { rings = 16, sides = 20, mod }: { rings?: number; sides?: number; mod?: (t: number, a: number) => number } = {},
) {
  return memo(`rev${key}`, () => {
    const positions: number[] = []
    for (let i = 0; i <= rings; i++) {
      const t = i / rings
      const [r, y] = profile(t)
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2
        const rr = r * (mod ? mod(t, a) : 1)
        positions.push(Math.cos(a) * rr, y, Math.sin(a) * rr)
      }
    }
    const index: number[] = []
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j
        const b = a + sides + 1
        index.push(a, a + 1, b, b, a + 1, b + 1)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  })
}

export function tube(points: THREE.Vector3[], r0: number, r1 = r0 * 0.5, sides = 6, segments = 0) {
  const curve = new THREE.CatmullRomCurve3(points)
  const steps = segments || Math.max(2, points.length * 3)
  const frames = curve.computeFrenetFrames(steps, false)
  const positions: number[] = []
  const p = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    curve.getPointAt(t, p)
    const r = r0 + (r1 - r0) * t
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2
      const nx = frames.normals[i]
      const bx = frames.binormals[i]
      positions.push(
        p.x + r * (Math.cos(a) * nx.x + Math.sin(a) * bx.x),
        p.y + r * (Math.cos(a) * nx.y + Math.sin(a) * bx.y),
        p.z + r * (Math.cos(a) * nx.z + Math.sin(a) * bx.z),
      )
    }
  }
  const index: number[] = []
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j
      const b = a + sides + 1
      index.push(a, b, a + 1, b, b + 1, a + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

export const IDENTITY = new THREE.Matrix4()

export const sphereGeo = (detail = 12) => memo(`sphere${detail}`, () => new THREE.SphereGeometry(1, detail, Math.max(6, Math.round(detail * 0.7))))
export const cylGeo = (sides = 8) => memo(`cyl${sides}`, () => new THREE.CylinderGeometry(1, 1, 1, sides, 1).translate(0, 0.5, 0))
export const coneGeo = (sides = 8) => memo(`cone${sides}`, () => new THREE.ConeGeometry(1, 1, sides, 1).translate(0, 0.5, 0))

export function blob(b: Builder, center: THREE.Vector3, radii: THREE.Vector3, color: THREE.ColorRepresentation, finish: Finish = 'matte', detail = 12, rotY = 0) {
  b.add(sphereGeo(detail), at(center, radii, rotY), finish, color)
}

export function stem(b: Builder, points: THREE.Vector3[], r0: number, r1: number, color: THREE.ColorRepresentation, sides = 6, finish: Finish = 'matte') {
  b.add(tube(points, r0, r1, sides), IDENTITY, finish, color)
}

export const pointOn = (points: THREE.Vector3[], t: number) => new THREE.CatmullRomCurve3(points).getPointAt(Math.min(1, Math.max(0, t)))
export const tangentOn = (points: THREE.Vector3[], t: number) => new THREE.CatmullRomCurve3(points).getTangentAt(Math.min(1, Math.max(0, t)))

export { shade }

export function facing(origin: THREE.Vector3, dir: THREE.Vector3, scale: number | THREE.Vector3 = 1, spin = 0) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize())
  q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin))
  return new THREE.Matrix4().compose(origin, q, typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale)
}

export function baked(key: string, draw: (b: Builder) => void) {
  return memo(`baked${key}`, () => {
    const inner = new Builder()
    draw(inner)
    const parts = inner.geometries().map(([, g]) => g)
    return (parts.length === 1 ? parts[0] : mergeGeometries(parts)) ?? new THREE.BufferGeometry()
  })
}
