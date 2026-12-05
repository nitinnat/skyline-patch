import * as THREE from 'three'
import {
  at,
  baked,
  blob,
  Builder,
  coneGeo,
  dirFrom,
  type Finish,
  leaf,
  type LeafSpec,
  orient,
  revolve,
  shade,
  sphereGeo,
  stem,
  tube,
  v3,
} from './kit'

const ORIGIN = v3()
const mul = (m: THREE.Matrix4, local: THREE.Matrix4) => m.clone().multiply(local)

export function paintBy(geometry: THREE.BufferGeometry, color: (p: THREE.Vector3) => THREE.Color) {
  const g = geometry.clone()
  const pos = g.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const p = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) color(p.fromBufferAttribute(pos, i)).toArray(colors, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}

export interface FlowerSpec {
  color: string
  size: number
  center?: string
  petals?: number
  reflex?: number
  pitch?: number
}

export function radialPetals(b: Builder, m: THREE.Matrix4, petal: LeafSpec, count: number, length: number, pitch: number, offset = 0, finish: Finish = 'petal', ring = 0) {
  for (let k = 0; k < count; k++) {
    const yaw = offset + (k / count) * Math.PI * 2
    const dir = dirFrom(yaw, pitch)
    b.add(leaf(petal), mul(m, orient(dir.clone().multiplyScalar(ring), dir, 0, length)), finish)
  }
}

export function starFlower(b: Builder, m: THREE.Matrix4, { color, size, center, petals = 5, reflex = 0.35, pitch = 0.1 }: FlowerSpec) {
  radialPetals(b, m, { color, profile: 'lance', aspect: 0.42, fold: 0.25, curl: reflex, vein: 0.04, tip: 0.04, segs: [6, 3] }, petals, size, pitch)
  if (center) b.add(coneGeo(8), mul(m, at(v3(0, -size * 0.05, 0), v3(size * 0.16, size * 0.42, size * 0.16))), 'petal', center)
}

export function flatFlower(b: Builder, m: THREE.Matrix4, { color, size, center, petals = 5, pitch = 0.08 }: FlowerSpec) {
  radialPetals(b, m, { color, profile: 'obovate', aspect: 0.85, fold: 0.04, curl: -0.04, cup: 0.04, vein: 0.03, tip: 0.02, segs: [6, 4] }, petals, size, pitch, 0.3)
  if (center) blob(b, v3(0, size * 0.03, 0).applyMatrix4(m), v3(size * 0.14, size * 0.08, size * 0.14), center, 'petal', 8)
}

export function daisy(b: Builder, m: THREE.Matrix4, { color, size, center = '#e0a020', petals = 18, pitch = 0.12 }: FlowerSpec) {
  radialPetals(b, m, { color, profile: 'linear', aspect: 0.2, fold: 0.2, curl: 0.12, vein: 0.03, tip: 0.04, segs: [6, 2] }, petals, size, pitch, 0, 'petal', size * 0.2)
  b.add(sphereGeo(10), mul(m, at(ORIGIN, v3(size * 0.3, size * 0.14, size * 0.3))), 'petal', center)
}

function drawPom(b: Builder, m: THREE.Matrix4, { color, size, center }: FlowerSpec, ruffle: number) {
  const rings = 5
  const deep = shade(color, -0.08, 0.05)
  for (let r = 0; r < rings; r++) {
    const pitch = -0.1 + (r / rings) * 1.35
    const count = Math.round(14 - r * 1.8)
    const len = size * (0.62 - r * 0.07)
    radialPetals(
      b,
      m,
      { color: r % 2 ? color : deep.getStyle(), profile: 'round', aspect: 0.75, fold: 0.1, cup: 0.25, wave: ruffle, waves: 2, curl: 0.05, vein: 0.02, tip: 0.05, segs: [4, 4] },
      count,
      len,
      pitch,
      r * 0.7,
      'petal',
      size * 0.12,
    )
  }
  b.add(sphereGeo(8), mul(m, at(v3(0, size * 0.18, 0), size * 0.22)), 'petal', center ?? deep)
}

export function cupFlower(b: Builder, m: THREE.Matrix4, { color, size, petals = 6, pitch = 1.1 }: FlowerSpec) {
  radialPetals(b, m, { color, profile: 'obovate', aspect: 0.8, fold: 0, cup: 0.35, curl: -0.12, vein: 0.03, tip: 0.06, segs: [6, 4] }, petals, size, pitch)
}

export function trumpet(b: Builder, m: THREE.Matrix4, { color, size, center, petals = 5 }: FlowerSpec, flare = 1) {
  const g = revolve(
    `trumpet${petals}-${flare}`,
    (t) => [0.08 + 0.12 * t + flare * 0.42 * t ** 3.2, t * (1 - 0.35 * t ** 4)],
    { rings: 12, sides: petals * 6, mod: (t, a) => 1 + 0.16 * t ** 4 * Math.cos(petals * a) },
  )
  const throat = new THREE.Color(center ?? shade(color, 0.12, -0.1).getStyle())
  const body = new THREE.Color(color)
  const c = new THREE.Color()
  b.add(paintBy(g, (p) => c.copy(throat).lerp(body, Math.min(1, p.y * 1.6))), mul(m, at(ORIGIN, size)), 'petal')
}

function drawSpike(b: Builder, m: THREE.Matrix4, { color, size }: FlowerSpec, whorls: number, floret: number, stalkColor: string) {
  stem(b, [v3(0, 0, 0), v3(0, size, 0)].map((p) => p.applyMatrix4(m)), size * 0.025, size * 0.012, stalkColor, 5)
  const deep = shade(color, -0.1, 0.05).getStyle()
  for (let w = 0; w < whorls; w++) {
    const t = 0.15 + (w / whorls) * 0.85
    const r = size * floret * (1 - t * 0.5)
    for (let k = 0; k < 5; k++) {
      const yaw = k * 1.256 + w * 0.6
      blob(b, v3(Math.sin(yaw) * r * 0.7, size * t, Math.cos(yaw) * r * 0.7).applyMatrix4(m), v3(r * 0.55, r * 0.75, r * 0.55), k % 2 ? color : deep, 'petal', 6)
    }
  }
}

function drawCluster(b: Builder, m: THREE.Matrix4, { color, size, petals = 5 }: FlowerSpec, count: number, floret: number) {
  const light = shade(color, 0.06).getStyle()
  for (let k = 0; k < count; k++) {
    const yaw = k * 2.4
    const tilt = 0.25 + 0.9 * Math.sqrt((k + 0.5) / count)
    const dir = dirFrom(yaw, Math.PI / 2 - tilt)
    const pos = dir.clone().multiplyScalar(size * 0.4)
    const fm = mul(m, orient(pos, dir, 0, 1))
    stem(b, [ORIGIN.clone().applyMatrix4(m), pos.clone().applyMatrix4(m)], size * 0.012, size * 0.01, '#6b8a45', 4)
    flatFlower(b, mul(fm, new THREE.Matrix4().makeRotationX(Math.PI / 2)), { color: k % 3 ? color : light, size: size * floret, petals })
  }
}

function drawRose(b: Builder, m: THREE.Matrix4, { color, size }: FlowerSpec) {
  const deep = shade(color, -0.08, 0.05).getStyle()
  for (let k = 0; k < 16; k++) {
    const inner = k / 16
    const pitch = 0.35 + inner * 1.05
    const yaw = k * 2.4
    const len = size * (0.62 - inner * 0.3)
    const dir = dirFrom(yaw, pitch)
    b.add(
      leaf({ color: k > 10 ? deep : color, profile: 'round', aspect: 1.1, fold: 0, cup: 0.45 + inner * 0.3, curl: -0.1 - inner * 0.25, vein: 0.02, tip: 0.04, segs: [5, 5] }),
      mul(m, orient(dir.clone().multiplyScalar(size * 0.06), dir, 0, len)),
      'petal',
    )
  }
  b.add(sphereGeo(8), mul(m, at(v3(0, size * 0.12, 0), v3(size * 0.16, size * 0.22, size * 0.16))), 'petal', deep)
}

export function sepals(b: Builder, m: THREE.Matrix4, size: number, color = '#4f7f35', count = 5, reflex = 0.1) {
  radialPetals(b, m, { color, profile: 'lance', aspect: 0.35, fold: 0.2, curl: reflex, vein: 0.02, segs: [4, 2] }, count, size, -0.15)
}

export function roundFruit(b: Builder, m: THREE.Matrix4, color: string, r: number, ribs = 6) {
  const g = revolve(`round${ribs}`, (t) => {
    const a = t * Math.PI
    return [Math.sin(a) * 1.0, -0.86 * (1 - Math.cos(a)) * 0.5 * 2 + 0.0]
  }, { rings: 12, sides: 18, mod: (t, a) => 1 + 0.035 * Math.cos(ribs * a) * Math.sin(t * Math.PI) ** 0.5 })
  b.add(g, mul(m, at(ORIGIN, r)), 'gloss', color)
  sepals(b, mul(m, at(v3(0, 0.02 * r, 0), 1)), r * 0.7, '#4f8a35', 5, 0.3)
}

export function ovalFruit(b: Builder, m: THREE.Matrix4, color: string, r: number, length = 2.2, calyx = '#5a7f3a') {
  const g = revolve('oval', (t) => [Math.sin(t * Math.PI) ** 0.75 * (0.75 + 0.35 * t), -t * length], { rings: 14, sides: 18 })
  b.add(g, mul(m, at(ORIGIN, r)), 'gloss', color)
  const cap = revolve('calyx', (t) => [0.25 + 0.75 * Math.sin(t * Math.PI * 0.5), -t * 0.45], { rings: 4, sides: 18, mod: (t, a) => 1 + 0.2 * t * Math.cos(5 * a) })
  b.add(cap, mul(m, at(v3(0, 0.05 * r, 0), r * 0.95)), 'matte', calyx)
  stem(b, [v3(0, 0, 0), v3(0, r * 0.45, 0)].map((p) => p.applyMatrix4(m)), r * 0.12, r * 0.09, calyx, 6)
}

export function podFruit(b: Builder, m: THREE.Matrix4, color: string, length: number, width: number, curve = 0.25, flat = 1, sides = 7) {
  const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => v3(Math.sin(t * Math.PI * 0.5) * curve * length, -t * length, 0))
  const g = tube(pts, width, width * 0.15, sides, 12)
  g.scale(1, 1, flat)
  b.add(g, m, 'gloss', color)
}

export function lemonFruit(b: Builder, m: THREE.Matrix4, color: string, r: number) {
  const g = revolve('lemon', (t) => {
    const s = Math.sin(t * Math.PI)
    return [s ** 0.85 + 0.0, -t * 2.5]
  }, { rings: 16, sides: 18, mod: (t) => 1 - 0.75 * Math.max(0, Math.abs(t - 0.5) - 0.38) * 4 })
  b.add(g, mul(m, at(ORIGIN, v3(r, r, r))), 'waxy', color)
}

export function strawberry(b: Builder, m: THREE.Matrix4, color: string, r: number) {
  const g = revolve('straw', (t) => [Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.55 + 0.0) * (1 - t * 0.55) + 0.02, -t * 1.5], {
    rings: 12,
    sides: 16,
  })
  const red = new THREE.Color(color)
  const seed = new THREE.Color('#f1d36a')
  const c = new THREE.Color()
  const painted = paintBy(g, (p) => {
    const a = Math.atan2(p.z, p.x)
    const hit = Math.sin(a * 9 + Math.floor(p.y * 9) * 1.7) > 0.93 && Math.sin(p.y * 28) > 0.2
    return c.copy(hit ? seed : red)
  })
  b.add(painted, mul(m, at(ORIGIN, r)), 'gloss')
  sepals(b, m, r * 0.9, '#3f7a30', 7, -0.05)
}

export function stalkTo(b: Builder, from: THREE.Vector3, to: THREE.Vector3, r: number, color = '#5f8a3c') {
  const mid = from.clone().lerp(to, 0.5).add(v3(0, r * 4, 0))
  stem(b, [from, mid, to], r, r * 0.8, color, 4)
}

export function hangDown(point: THREE.Vector3, yaw = 0, tilt = 0) {
  return at(point, 1, yaw, tilt, 0)
}

export function cotyledons(b: Builder, top: THREE.Vector3, size: number, color = '#8ccf5f', yaw = 0) {
  for (const s of [-1, 1])
    b.add(
      leaf({ color, profile: 'elliptic', aspect: 0.55, fold: 0.1, curl: 0.05, vein: 0.05, segs: [6, 3] }),
      orient(top, dirFrom(yaw + (s * Math.PI) / 2, 0.35), 0, size),
    )
}

export function seedlingStem(b: Builder, height: number, color = '#79a855') {
  stem(b, [v3(0, 0, 0), v3(0.003, height * 0.5, 0), v3(0, height, 0.004)], 0.007, 0.005, color, 5)
  return v3(0, height, 0.004)
}

export interface CompoundSpec {
  length: number
  pairs: number
  leaflet: LeafSpec
  size: number
  droop?: number
  spread?: number
  grow?: number
  terminal?: boolean
  rachis?: string
  alternate?: number
}

export function compoundLeaf(b: Builder, m: THREE.Matrix4, spec: CompoundSpec) {
  const { length, pairs, leaflet, size, droop = 0.25, spread = 0.9, grow = 0.4, terminal = true, rachis, alternate = 0 } = spec
  const along = (t: number) => v3(0, -droop * length * t * t, length * t)
  const pts = [0, 0.25, 0.5, 0.75, 1].map(along)
  stem(b, pts.map((p) => p.clone().applyMatrix4(m)), size * 0.06, size * 0.03, rachis ?? shade(leaflet.color, 0.06, -0.1).getStyle(), 4)
  for (let k = 0; k < pairs; k++) {
    const t = 0.25 + (k / Math.max(1, pairs)) * 0.65
    const s = size * (1 - grow + grow * (k / Math.max(1, pairs - 1 || 1)))
    for (const side of [-1, 1]) {
      const p = along(t + side * alternate * 0.04)
      const dir = v3(side * Math.sin(spread), -droop * 0.6 * t, Math.cos(spread))
      b.add(leaf(leaflet), mul(m, orient(p, dir, side * 0.15, s)))
    }
  }
  if (terminal) {
    const p = along(1)
    b.add(leaf(leaflet), mul(m, orient(p, v3(0, -droop * 1.2, 1), 0, size * 1.05)))
  }
}

export interface FrondSpec {
  length: number
  pinnae: number
  pinna: LeafSpec
  pinnaLength: number
  arch?: number
  angle?: number
  rachis?: string
  rachisWidth?: number
}

export function frond(b: Builder, m: THREE.Matrix4, spec: FrondSpec) {
  const { length, pinnae, pinna, pinnaLength, arch = 0.35, angle = 0.95, rachis, rachisWidth = 0.012 } = spec
  const along = (t: number) => v3(0, -arch * length * t * t, length * t)
  const pts = [0, 0.25, 0.5, 0.75, 1].map(along)
  stem(b, pts.map((p) => p.clone().applyMatrix4(m)), rachisWidth, rachisWidth * 0.3, rachis ?? shade(pinna.color, -0.02, -0.15).getStyle(), 4)
  for (let k = 0; k < pinnae; k++) {
    const t = 0.1 + (k / pinnae) * 0.88
    const len = pinnaLength * Math.sin(Math.PI * (0.15 + t * 0.85)) ** 0.7
    const p = along(t)
    for (const side of [-1, 1]) {
      const dir = v3(side * Math.sin(angle), -arch * t * 0.8 - 0.15, Math.cos(angle))
      b.add(leaf(pinna), mul(m, orient(p, dir, side * 0.4, len)))
    }
  }
}

export function bellFruit(b: Builder, m: THREE.Matrix4, color: string, r: number) {
  const g = revolve(
    'bell',
    (t) => {
      const body = t < 0.12 ? 0.55 + (t / 0.12) * 0.4 : t > 0.85 ? 0.95 * Math.sqrt(Math.max(0, 1 - ((t - 0.85) / 0.15) ** 2)) : 0.95 + 0.05 * Math.sin(t * 3)
      return [body, -t * 1.35]
    },
    { rings: 16, sides: 24, mod: (t, a) => 1 + 0.13 * Math.cos(4 * a) * Math.min(1, t * 4) },
  )
  b.add(g, mul(m, at(ORIGIN, r)), 'gloss', color)
  b.add(sphereGeo(8), mul(m, at(v3(0, 0.02 * r, 0), v3(r * 0.35, r * 0.12, r * 0.35))), 'matte', '#4f7a32')
  stem(b, [v3(0, 0.02 * r, 0), v3(0.05 * r, 0.35 * r, 0), v3(0.15 * r, 0.5 * r, 0)].map((p) => p.applyMatrix4(m)), r * 0.09, r * 0.07, '#4f7a32', 6)
}

export function ribbedPod(b: Builder, m: THREE.Matrix4, color: string, length: number, width: number) {
  const g = revolve('okra', (t) => [Math.min(1, t * 6) * (1 - t) ** 0.7, t], { rings: 14, sides: 20, mod: (_t, a) => 1 + 0.16 * Math.abs(Math.cos(2.5 * a)) })
  b.add(g, mul(m, at(ORIGIN, v3(width, length, width))), 'waxy', color)
  b.add(sphereGeo(8), mul(m, at(ORIGIN, v3(width * 0.7, width * 0.5, width * 0.7))), 'matte', '#4f7a32')
}

export function cucumberFruit(b: Builder, m: THREE.Matrix4, color: string, length: number, width: number) {
  const g = revolve('cuke', (t) => [Math.sin(Math.min(1, t * 1.02) * Math.PI) ** 0.25 * (1 - 0.1 * t), -t], {
    rings: 18,
    sides: 16,
    mod: (t, a) => 1 + 0.04 * Math.sin(a * 7 + t * 23) * Math.sin(t * 37),
  })
  const dark = new THREE.Color(color)
  const light = new THREE.Color(color).offsetHSL(0.02, -0.05, 0.12)
  const c = new THREE.Color()
  const painted = paintBy(g, (p) => {
    const a = Math.atan2(p.z, p.x)
    return c.copy(dark).lerp(light, Math.max(0, Math.sin(a * 5)) ** 3 * 0.6 + Math.max(0, -p.y - 0.75) * 1.2)
  })
  b.add(painted, mul(m, at(ORIGIN, v3(width, length, width))), 'waxy')
}

export function tendril(b: Builder, from: THREE.Vector3, dir: THREE.Vector3, length: number, color = '#7aa84a') {
  const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize()
  const up = dir.clone().cross(side).normalize()
  const pts: THREE.Vector3[] = []
  for (let i = 0; i <= 14; i++) {
    const t = i / 14
    const coil = t > 0.4 ? (t - 0.4) * 1.6 : 0
    const a = coil * Math.PI * 6
    pts.push(
      from
        .clone()
        .addScaledVector(dir, length * Math.min(t, 0.5))
        .addScaledVector(side, Math.sin(a) * length * 0.12 * coil)
        .addScaledVector(up, (Math.cos(a) - 1) * length * 0.12 * coil),
    )
  }
  stem(b, pts, 0.004, 0.002, color, 3)
}

export function recolor(geometry: THREE.BufferGeometry, fn: (p: THREE.Vector3, color: THREE.Color) => void) {
  const g = geometry.clone()
  const pos = g.attributes.position
  const colors = g.attributes.color
  const p = new THREE.Vector3()
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    c.fromBufferAttribute(colors, i)
    fn(p.fromBufferAttribute(pos, i), c)
    colors.setXYZ(i, c.r, c.g, c.b)
  }
  return g
}

export function fleshyLeaf(key: string, { teeth = 0, flat = 0.45, speckle = '', color }: { teeth?: number; flat?: number; speckle?: string; color: string }) {
  const g = revolve(
    `fleshy-${key}-${teeth}`,
    (t) => [Math.min(1, t * 8) * (1 - t) ** 0.9 * 0.5 + 0.002, t],
    { rings: 18, sides: 14, mod: (t, a) => 1 + (teeth ? 0.22 * ((t * teeth) % 1) ** 3 * Math.abs(Math.cos(a)) ** 10 : 0) },
  ).clone()
  g.scale(1, 1, flat)
  const base = new THREE.Color(color)
  const spot = new THREE.Color(speckle || color)
  const c = new THREE.Color()
  return paintBy(g, (p) => {
    const hit = speckle && Math.sin(p.y * 61 + Math.atan2(p.z, p.x) * 5) * Math.sin(p.y * 23 - p.x * 40) > 0.75
    return c.copy(base).offsetHSL(0, 0, (p.y - 0.5) * 0.06).lerp(spot, hit ? 0.6 : 0)
  })
}

const UNIT = new THREE.Matrix4()
const sized = (m: THREE.Matrix4, size: number) => m.clone().multiply(new THREE.Matrix4().makeScale(size, size, size))

export function spike(b: Builder, m: THREE.Matrix4, spec: FlowerSpec, whorls = 9, floret = 0.12, stalkColor = '#5d7a3a') {
  const g = baked(`spike|${spec.color}|${whorls}|${floret}|${stalkColor}`, (inner) => drawSpike(inner, UNIT, { ...spec, size: 1 }, whorls, floret, stalkColor))
  b.add(g, sized(m, spec.size), 'petal')
}

export function pom(b: Builder, m: THREE.Matrix4, spec: FlowerSpec, ruffle = 0.08) {
  b.add(baked(`pom|${spec.color}|${spec.center}|${ruffle}`, (inner) => drawPom(inner, UNIT, { ...spec, size: 1 }, ruffle)), sized(m, spec.size), 'petal')
}

export function cluster(b: Builder, m: THREE.Matrix4, spec: FlowerSpec, count = 12, floret = 0.22) {
  b.add(baked(`cluster|${spec.color}|${spec.petals}|${count}|${floret}`, (inner) => drawCluster(inner, UNIT, { ...spec, size: 1 }, count, floret)), sized(m, spec.size), 'petal')
}

export function rose(b: Builder, m: THREE.Matrix4, spec: FlowerSpec) {
  b.add(baked(`rose|${spec.color}`, (inner) => drawRose(inner, UNIT, { ...spec, size: 1 })), sized(m, spec.size), 'petal')
}
