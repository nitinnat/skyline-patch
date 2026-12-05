import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { chilly, createFlock, type Habitat, type Heard, type Kind, MOST, type Sky, type Spot } from './flock'
import { now, play, reducedMotion, spring } from './motion'
import { hash, rng, windStrength } from './plants/kit'

const rand = (seed: number) => {
  const n = Math.sin(seed * 91.7) * 43758.5453
  return n - Math.floor(n)
}

export function animatePlantIn(plant: THREE.Object3D) {
  if (reducedMotion()) return
  const base = plant.scale.clone()
  plant.scale.copy(base).multiplyScalar(0.4)
  play((t) => {
    if (t >= 0.8) {
      plant.scale.copy(base)
      return false
    }
    const k = 0.4 + 0.6 * spring(t, 14, 6)
    plant.scale.set(base.x * k, base.y * (0.4 + 0.6 * spring(t * 1.1, 14, 6)), base.z * k)
    return true
  })
}

const dropGeo = new THREE.SphereGeometry(1, 8, 6)
const ringGeo = new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2)
const sparkGeo = new THREE.OctahedronGeometry(1)
const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const spin = new THREE.Quaternion()
const size = new THREE.Vector3()
const euler = new THREE.Euler()

// Drops thrown from the soil up to `rise` above it, so they clear the leaves of the plant they water: big, bright drops
// that still read as water from a laptop's zoom.
export function playWaterSplash(scene: THREE.Object3D, position: THREE.Vector3, scale = 1, rise = 0.6) {
  const reduced = reducedMotion()
  const count = reduced ? 12 : 64
  const material = new THREE.MeshStandardMaterial({
    color: 0x5cc0ff,
    emissive: 0x2a8be0,
    emissiveIntensity: 0.8,
    roughness: 0.15,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })
  const drops = new THREE.InstancedMesh(dropGeo, material, count)
  drops.frustumCulled = false
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.85, depthWrite: false })
  const ring = new THREE.Mesh(ringGeo, ringMaterial)
  ring.position.copy(position).setY(position.y + 0.01 * scale)
  const outer = new THREE.Mesh(ringGeo, ringMaterial)
  outer.position.copy(ring.position)
  scene.add(drops, ring, outer)
  const velocities = Array.from({ length: count }, (_, i) => {
    const a = rand(i + 1) * Math.PI * 2
    const out = (0.4 + rand(i + 7) * 1.3) * scale
    return new THREE.Vector3(Math.cos(a) * out, Math.sqrt(19.6 * scale * rise * (0.55 + rand(i + 13) * 0.5)), Math.sin(a) * out)
  })
  const life = reduced ? 0.45 : 1.5
  play((t) => {
    if (t >= life) {
      scene.remove(drops, ring, outer)
      drops.dispose()
      material.dispose()
      ringMaterial.dispose()
      return false
    }
    const fade = 1 - t / life
    velocities.forEach((v, i) => {
      at.copy(position).addScaledVector(v, t)
      at.y = Math.max(position.y, at.y - 4.9 * scale * t * t)
      const r = 0.11 * scale * (0.45 + fade * 0.55)
      drops.setMatrixAt(i, matrix.compose(at, spin.identity(), size.set(r, r * 1.3, r)))
    })
    drops.instanceMatrix.needsUpdate = true
    material.opacity = 0.95 * fade
    ring.scale.setScalar(scale * (0.08 + t * 0.6))
    outer.scale.setScalar(scale * (0.05 + Math.max(0, t - 0.15) * 0.95))
    outer.visible = t > 0.15
    ringMaterial.opacity = 0.85 * fade
    return true
  })
}

// A cloche set over a pot drops into place with a small bounce.
export function settleCloche(cloche: THREE.Object3D) {
  if (reducedMotion()) return
  const { y } = cloche.position
  const base = cloche.scale.clone()
  play((t) => {
    if (t >= 0.7) {
      cloche.position.y = y
      cloche.scale.copy(base)
      return false
    }
    const k = spring(t, 16, 7)
    cloche.position.y = y + 0.6 * (1 - k)
    cloche.scale.copy(base).multiplyScalar(1.15 - 0.15 * k)
    return true
  })
}

// A cloche taken off rises and shrinks away from where it stood.
export function liftCloche(scene: THREE.Object3D, cloche: THREE.Object3D) {
  if (reducedMotion()) return
  scene.attach(cloche)
  const { y } = cloche.position
  const base = cloche.scale.clone()
  play((t) => {
    if (t >= 0.6) {
      scene.remove(cloche)
      return false
    }
    const k = t / 0.6
    cloche.position.y = y + 0.9 * (1 - (1 - k) ** 2)
    cloche.scale.copy(base).multiplyScalar(1 - 0.7 * k)
    return true
  })
}

export function playLevelBurst(parent: THREE.Object3D, height = 1.7) {
  const reduced = reducedMotion()
  const count = reduced ? 10 : 36
  const life = reduced ? 0.7 : 1.6
  const material = new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const sparks = new THREE.InstancedMesh(sparkGeo, material, count)
  sparks.frustumCulled = false
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const glow = new THREE.Mesh(ringGeo, glowMaterial)
  glow.position.y = 0.03
  const burst = new THREE.Group().add(sparks, glow)
  parent.add(burst)
  const seeds = Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + rand(i + 2),
    reach: height * (0.32 + rand(i + 4) * 0.22),
    rise: height * (0.35 + rand(i + 6) * 0.75),
    delay: rand(i + 8) * life * 0.3,
  }))
  play((t) => {
    if (t >= life) {
      parent.remove(burst)
      sparks.dispose()
      material.dispose()
      glowMaterial.dispose()
      return false
    }
    seeds.forEach(({ angle, reach, rise, delay }, i) => {
      const k = Math.max(0, Math.min(1, (t - delay) / (life - delay)))
      const out = 1 - (1 - k) ** 3
      const a = angle + (reduced ? 0 : out * 2.4)
      at.set(Math.cos(a) * reach * (0.6 + out * 0.4), height * 0.15 + rise * (reduced ? 0.5 : out), Math.sin(a) * reach * (0.6 + out * 0.4))
      const s = 0.075 * height * Math.sin(k * Math.PI)
      sparks.setMatrixAt(i, matrix.compose(at, spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t * 6 + i), size.set(s * 0.7, s * 1.4, s * 0.7)))
    })
    sparks.instanceMatrix.needsUpdate = true
    material.opacity = Math.min(1, (life - t) / (life * 0.35))
    const swell = 1 - (1 - Math.min(1, t / (life * 0.6))) ** 3
    glow.scale.setScalar(height * (0.15 + swell * 0.55))
    glowMaterial.opacity = 0.65 * (1 - t / life)
    return true
  })
}

const MOTES = [0x8fd14f, 0x5fae3e, 0xf6c945, 0xb6e36a]

function softDisc() {
  const geometry = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  const { count } = geometry.attributes.position
  const colors = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) colors.set([1, 1, 1, i === 0 ? 1 : 0], i * 4)
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
}

const discGeo = softDisc()
const haloGeo = new THREE.RingGeometry(0.9, 1, 64).rotateX(-Math.PI / 2)

// A plant springs into its new stage: a flash of light on the soil with a ring running out from it, and leaves and
// gold sparks spiralling up past the plant. The light is additive so it reads at normal zoom.
export function playGrowth(plant: THREE.Object3D) {
  const parent = plant.parent
  if (!parent) return
  const reduced = reducedMotion()
  const life = reduced ? 0.8 : 2.2
  const height = Math.max(0.3, new THREE.Box3().setFromObject(plant).getSize(size).y)
  const reach = Math.max(0.35, height * 0.55)
  const base = plant.scale.clone()
  const turn = plant.rotation.y
  const leaves = reduced ? 0 : 28
  const glints = reduced ? 0 : 22
  const additive = (color: number, vertexColors = false) =>
    new THREE.MeshBasicMaterial({ color, vertexColors, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const leafMaterial = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
  const motes = new THREE.InstancedMesh(sparkGeo, leafMaterial, leaves)
  for (let i = 0; i < leaves; i++) motes.setColorAt(i, new THREE.Color(MOTES[i % MOTES.length]))
  const sparkMaterial = additive(0xffd76a)
  const sparks = new THREE.InstancedMesh(sparkGeo, sparkMaterial, glints)
  const glowMaterial = additive(0xffdf96, true)
  const glow = new THREE.Mesh(discGeo, glowMaterial)
  glow.position.y = 0.04
  const ringMaterial = additive(0xffe08a)
  const ring = new THREE.Mesh(haloGeo, ringMaterial)
  ring.position.y = 0.05
  motes.frustumCulled = sparks.frustumCulled = false
  const moment = new THREE.Group().add(glow, ring, motes, sparks)
  moment.position.copy(plant.position)
  parent.add(moment)
  const seeds = Array.from({ length: leaves + glints }, (_, i) => ({
    angle: (i / (i < leaves ? leaves : glints)) * Math.PI * 2 + rand(i + 21),
    out: reach * (i < leaves ? 0.45 + rand(i + 23) * 0.55 : 0.25 + rand(i + 23) * 0.5),
    rise: height * (i < leaves ? 0.6 + rand(i + 25) * 0.8 : 0.9 + rand(i + 25) * 0.9),
    delay: 0.08 + rand(i + 27) * 0.45,
    whirl: 1.2 + rand(i + 29) * 1.6,
    tilt: rand(i + 31) * Math.PI,
  }))
  play((t) => {
    if (t >= life) {
      plant.scale.copy(base)
      plant.rotation.y = turn
      parent.remove(moment)
      motes.dispose()
      sparks.dispose()
      for (const material of [leafMaterial, sparkMaterial, glowMaterial, ringMaterial]) material.dispose()
      return false
    }
    if (!reduced) {
      const k = 0.3 + 0.7 * spring(t, 11, 4.5)
      plant.scale.set(base.x * k, base.y * (0.3 + 0.7 * spring(t * 1.08, 11, 4.5)), base.z * k)
      plant.rotation.y = turn - 0.45 * Math.exp(-4 * t) * Math.cos(7 * t)
    }
    seeds.forEach(({ angle, out, rise, delay, whirl, tilt }, i) => {
      const k = Math.max(0, Math.min(1, (t - delay) / (life - delay)))
      const eased = 1 - (1 - k) ** 2
      const a = angle + eased * whirl
      const r = out * (0.3 + eased * 0.7)
      at.set(Math.cos(a) * r, height * 0.15 + rise * eased + Math.sin(k * Math.PI * 3 + i) * 0.04, Math.sin(a) * r)
      const s = Math.max(height, 0.7) * Math.min(1, Math.sin(k * Math.PI) * 1.6)
      if (i < leaves) {
        spin.setFromEuler(euler.set(tilt + t * 2, a + t * 3, 0))
        motes.setMatrixAt(i, matrix.compose(at, spin, size.set(s * 0.077, s * 0.14, s * 0.025)))
      } else {
        const twinkle = 0.6 + 0.4 * Math.sin(t * 14 + i * 2.3)
        spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t * 5 + i)
        sparks.setMatrixAt(i - leaves, matrix.compose(at, spin, size.set(s * 0.055, s * 0.11, s * 0.055).multiplyScalar(twinkle)))
      }
    })
    motes.instanceMatrix.needsUpdate = true
    sparks.instanceMatrix.needsUpdate = true
    const fade = Math.min(1, (life - t) / (life * 0.3))
    leafMaterial.opacity = fade
    sparkMaterial.opacity = fade
    const swell = 1 - (1 - Math.min(1, t / (life * 0.4))) ** 3
    glow.scale.setScalar(reach * (0.5 + swell * 1.1))
    glowMaterial.opacity = 0.6 * Math.min(1, t / 0.12) * (1 - t / life) ** 1.4
    const run = Math.min(1, t / (life * 0.55))
    ring.scale.setScalar(reach * (0.4 + (1 - (1 - run) ** 2) * 1.8))
    ringMaterial.opacity = 0.7 * (1 - run) * Math.min(1, t / 0.08)
    return true
  })
}

export function popMarker(marker: THREE.Object3D) {
  const parent = marker.parent
  if (!parent || reducedMotion()) {
    marker.removeFromParent()
    return Promise.resolve()
  }
  const base = marker.scale.clone()
  const material = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, depthWrite: false })
  const count = 14
  const sparks = new THREE.InstancedMesh(sparkGeo, material, count)
  sparks.frustumCulled = false
  sparks.position.copy(marker.position)
  parent.add(sparks)
  const reach = 0.5 * base.x
  return new Promise<void>((resolve) => {
    play((t) => {
      if (t >= 0.7) {
        marker.removeFromParent()
        marker.scale.copy(base)
        parent.remove(sparks)
        sparks.dispose()
        material.dispose()
        resolve()
        return false
      }
      const grow = t < 0.12 ? 1 + (t / 0.12) * 0.35 : Math.max(0, 1.35 * (1 - (t - 0.12) / 0.2))
      marker.scale.copy(base).multiplyScalar(grow)
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2
        const r = reach * Math.sin(Math.min(1, t / 0.5) * Math.PI * 0.5)
        at.set(Math.cos(a) * r, Math.sin(a * 3) * r * 0.4 + t * 0.3 * base.y, Math.sin(a) * r)
        const s = 0.035 * base.x * (1 - t / 0.7)
        sparks.setMatrixAt(i, matrix.compose(at, spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t * 8 + i), size.set(s, s * 1.6, s)))
      }
      sparks.instanceMatrix.needsUpdate = true
      material.opacity = 1 - t / 0.7
      return true
    })
  })
}

const FLAP = `attribute float wing;
attribute vec2 pose;
vec3 turned(vec3 p) {
  float a = pose.x * wing;
  return vec3(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), p.z);
}
vec3 flapped(vec3 p) {
  p.x *= mix(1.0, pose.y, abs(wing));
  return turned(p);
}`

// Wings hinge on the body's long axis: each instance's pose is its wing angle and how far its wings are spread.
function flapping<T extends THREE.Material>(material: T) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${FLAP}`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = turned(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = flapped(transformed);')
  }
  material.customProgramCacheKey = () => 'creature-flap'
  return material
}

type Paint = number | ((p: THREE.Vector3) => THREE.Color)

const point = new THREE.Vector3()
const hue = new THREE.Color()
const smoothstep = (low: number, high: number, v: number) => THREE.MathUtils.smoothstep(v, low, high)

function piece(geometry: THREE.BufferGeometry, paint: Paint, wing = 0) {
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++)
    (typeof paint === 'number' ? hue.setHex(paint) : paint(point.fromBufferAttribute(position, i))).toArray(colors, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('wing', new THREE.BufferAttribute(new Float32Array(position.count).fill(wing), 1))
  geometry.deleteAttribute('uv')
  return geometry
}

function outline(points: number[][]) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (const [cx, cy, x, y] of points.slice(1)) shape.quadraticCurveTo(cx, cy, x, y)
  return shape
}

// A right wing lying flat from the hinge along +x, and its mirror with the winding turned back so both face up.
function wings(points: number[][], paint: Paint, lift = 0) {
  const right = piece(new THREE.ShapeGeometry(outline(points), 8).rotateX(-Math.PI / 2).translate(0, lift, 0), paint, 1)
  const left = right.clone().scale(-1, 1, 1)
  left.setAttribute('wing', new THREE.BufferAttribute(new Float32Array(left.attributes.position.count).fill(-1), 1))
  const { index } = left
  if (index)
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i)
      index.setX(i, index.getX(i + 2))
      index.setX(i + 2, first)
    }
  return [right, left]
}

function merged(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return geometry
}

function butterflyGeometry() {
  const fade = (tip: number) => (p: THREE.Vector3) => {
    const r = Math.hypot(p.x, p.z)
    return hue.setScalar(r > tip ? 0.28 : 1 - 0.3 * smoothstep(0.15, 0.85, r))
  }
  return merged([
    piece(new THREE.CapsuleGeometry(0.045, 0.42, 3, 8).rotateX(Math.PI / 2).translate(0, -0.02, 0.02), 0x2b2420),
    ...wings([[0, -0.04], [0.35, -0.5, 0.92, -0.42], [0.85, -0.05, 0.5, 0.06], [0.2, 0.08, 0, 0.06]], fade(0.78)),
    ...wings([[0, 0.02], [0.55, 0, 0.55, 0.32], [0.45, 0.62, 0.12, 0.42], [0.02, 0.3, 0, 0.02]], fade(9), -0.005),
  ])
}

function beeGeometry() {
  const stripes = (p: THREE.Vector3) => hue.setHex(p.z < -0.42 || Math.floor((p.z + 0.6) * 7) % 2 ? 0x2a2018 : 0xe7b03a)
  return merged([
    piece(new THREE.SphereGeometry(0.5, 12, 8).scale(0.32, 0.3, 0.5).translate(0, -0.14, -0.08), stripes),
    piece(new THREE.SphereGeometry(0.16, 8, 6).translate(0, -0.1, 0.44), 0x2a2018),
    ...wings([[0.02, 0.02], [0.2, -0.16, 0.5, 0.08], [0.45, 0.32, 0.02, 0.12]], 0xdfe8ee),
  ])
}

function birdGeometry() {
  const brown = new THREE.Color(0x8a6748)
  const cream = new THREE.Color(0xe8d9bc)
  const tip = new THREE.Color(0x5a4230)
  const belly = (p: THREE.Vector3) => hue.lerpColors(cream, brown, smoothstep(-0.26, -0.04, p.y))
  const feather = (p: THREE.Vector3) => hue.setHex(0x7a5a3e).lerp(tip, smoothstep(0.2, 0.6, p.x))
  return merged([
    piece(new THREE.SphereGeometry(0.5, 14, 10).scale(0.44, 0.38, 0.6).translate(0, -0.12, -0.02), belly),
    piece(new THREE.SphereGeometry(0.22, 12, 8).translate(0, 0.05, 0.36), 0x7d5d42),
    piece(new THREE.ConeGeometry(0.055, 0.17, 6).rotateX(Math.PI / 2).translate(0, 0.02, 0.6), 0x4a3a2a),
    piece(new THREE.BoxGeometry(0.2, 0.035, 0.36).rotateX(0.35).translate(0, -0.06, -0.5), 0x5e4430),
    ...[-0.08, 0.08].map((x) => piece(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 4).translate(x, -0.31, 0.04), 0x9b7b5e)),
    ...wings([[0, -0.16], [0.45, -0.08, 0.66, 0.4], [0.4, 0.3, 0.38, 0.32], [0.2, 0.36, 0, 0.3]], feather, 0.02),
  ])
}

const SCALE: Record<Kind, number> = { butterfly: 0.21, moth: 0.17, bee: 0.09, bird: 0.25 }
const RISE: Record<Kind, number> = { butterfly: 0.05, moth: 0, bee: 0, bird: 0.43 }
const TINTS: Record<Kind, number[]> = {
  butterfly: [0xe8964a, 0xf3eedb, 0x9cb9e0, 0xf0d36a],
  moth: [0xbfae8e, 0xd2c5a6, 0xa8987a, 0xc9b896, 0xb3a283, 0xd8ccb0],
  bee: [0xffffff, 0xfff4e0, 0xffffff],
  bird: [0xffffff, 0xf2e6da, 0xe4e8ea],
}
const turn = new THREE.Euler(0, 0, 0, 'YXZ')
const FIREFLIES = 36

export interface LifeOptions {
  scale?: number
  winter?: boolean
  habitat?: Habitat
  hero?: Spot
  sound?: (name: 'flutter' | 'hum') => void
}

// The farm's small lives: butterflies, bees, birds and moths from the flock, and fireflies over the bounds at night,
// drawn as four instanced meshes and stepped on the shared motion runner. Winter, or air too cold for insects (`feel`),
// keeps only the birds, and reduced motion shows none of them.
export function addAmbientLife(scene: THREE.Object3D, bounds: THREE.Box3, options: LifeOptions = {}) {
  const object = new THREE.Group()
  if (reducedMotion()) return { object, inhabit() {}, feel() {}, dispose() {} }
  const { scale = 1, winter = false, hero = { x: Infinity, y: 0, z: Infinity }, sound = () => {} } = options
  const span = bounds.getSize(new THREE.Vector3())
  const middle = bounds.getCenter(new THREE.Vector3())
  const habitat = options.habitat ?? {
    flowers: [-1, 1].flatMap((dx) => [-1, 1].map((dz) => ({ x: middle.x + dx * span.x * 0.4, y: bounds.min.y, z: middle.z + dz * span.z * 0.4 }))),
    ground: [],
    shelter: [],
    perches: [],
    lamps: [],
  }
  const flock = createFlock(habitat, rng(hash(`${bounds.min.x},${bounds.min.z}`)))
  const material = flapping(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }))
  const depth = flapping(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }))
  const herd = (geometry: THREE.BufferGeometry, kinds: Kind[]) => {
    const most = kinds.reduce((sum, kind) => sum + MOST[kind], 0)
    geometry.setAttribute('pose', new THREE.InstancedBufferAttribute(new Float32Array(most * 2), 2))
    const mesh = new THREE.InstancedMesh(geometry, material, most)
    mesh.frustumCulled = false
    mesh.setColorAt(0, hue.setHex(0xffffff))
    mesh.count = 0
    mesh.visible = false
    object.add(mesh)
    return { mesh, kinds, pose: geometry.getAttribute('pose') }
  }
  const herds = [herd(butterflyGeometry(), ['butterfly', 'moth']), herd(beeGeometry(), ['bee']), herd(birdGeometry(), ['bird'])]
  const birds = herds[2].mesh
  birds.castShadow = true
  birds.customDepthMaterial = depth
  const tints = flock.all.map(({ kind, index }) => new THREE.Color(TINTS[kind][index]))

  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  const flies = new THREE.InstancedMesh(dropGeo, glowMaterial, FIREFLIES)
  flies.frustumCulled = false
  flies.count = 0
  flies.visible = false
  object.add(flies)
  const seeds = Array.from({ length: FIREFLIES }, (_, i) => [rand(i + 3), rand(i + 5), rand(i + 11), rand(i + 17) * 6])
  const height = (k: number) => bounds.min.y + Math.max(span.y, 1.5 * scale) * k

  const draw = ({ mesh, kinds, pose }: (typeof herds)[number]) => {
    let n = 0
    for (let i = 0; i < flock.all.length; i++) {
      const c = flock.all[i]
      if (c.shown <= 0 || !kinds.includes(c.kind)) continue
      const s = SCALE[c.kind] * scale * c.shown
      turn.set(c.tilt, c.heading, 0)
      mesh.setMatrixAt(n, matrix.compose(at.set(c.x, c.y + RISE[c.kind] * s, c.z), spin.setFromEuler(turn), size.setScalar(s)))
      mesh.setColorAt(n, tints[i])
      pose.setXY(n, c.flap, c.spread)
      n++
    }
    mesh.count = n
    mesh.visible = n > 0
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    pose.needsUpdate = true
  }

  const glimmer = (time: number) => {
    for (let i = 0; i < flies.count; i++) {
      const [sx, sy, sz, p] = seeds[i]
      at.set(
        bounds.min.x + span.x * sx + Math.sin(time * 0.5 + p) * 0.8 * scale,
        height(0.15 + sy * 0.5) + Math.sin(time * 0.9 + p * 2) * 0.25 * scale,
        bounds.min.z + span.z * sz + Math.cos(time * 0.4 + p) * 0.8 * scale,
      )
      const r = 0.04 * scale * (0.6 + 0.4 * Math.sin(time * 3 + p * 5))
      flies.setMatrixAt(i, matrix.compose(at, spin.identity(), size.set(r, r, r)))
    }
    flies.instanceMatrix.needsUpdate = true
  }

  const sky: Sky = { dark: 0, wet: 0, gust: 1, cold: winter }
  const heard: Heard = { flutter: false, hum: false }
  let last = 0
  let hummed = -Infinity
  const stop = play((t) => {
    sky.dark = Number(scene.userData.glow ?? 0)
    sky.wet = Number(scene.userData.precip ?? 0)
    sky.gust = windStrength()
    flock.step(Math.min(0.05, t - last), sky, hero, heard)
    last = t
    if (heard.flutter) sound('flutter')
    if (heard.hum && t - hummed > 3.5) {
      hummed = t
      sound('hum')
    }
    for (const one of herds) draw(one)
    flies.count = sky.dark > 0.05 && !winter ? Math.round(FIREFLIES * (1 - Math.min(1, sky.wet * 2.5))) : 0
    flies.visible = flies.count > 0
    glowMaterial.opacity = Math.min(1, sky.dark)
    glimmer(now())
    return true
  })
  scene.add(object)
  return {
    object,
    inhabit: flock.inhabit,
    feel(temperatureF: number | null) {
      sky.cold = winter || chilly(temperatureF)
    },
    dispose() {
      stop()
      scene.remove(object)
      flies.dispose()
      glowMaterial.dispose()
      for (const { mesh } of herds) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      material.dispose()
      depth.dispose()
    },
  }
}
