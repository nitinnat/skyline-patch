import * as THREE from 'three'
import type { CareAction } from '../api/types'
import { play, reducedMotion } from './motion'
import { type Pose, posed } from './plants/kit'

type Motion = 'bounce' | 'nod' | 'stretch'
type Glint = 'drops' | 'motes' | 'sparkle' | 'pulse'
export type Reaction = { motion?: Motion; sheen?: boolean; glint?: Glint }

const QUIET: Reaction = {}
const SHEEN: Reaction = { sheen: true }

export const REACTIONS: Record<CareAction, Reaction> = {
  watered: { motion: 'bounce', sheen: true, glint: 'drops' },
  soil_wet: { motion: 'nod' },
  sheltered: { glint: 'pulse' },
  unsheltered: { motion: 'stretch', glint: 'motes' },
  looked_ok: { glint: 'sparkle' },
  looked_off: QUIET,
  looked_better: { glint: 'sparkle' },
  looked_same: QUIET,
  looked_worse: QUIET,
  fed: QUIET,
  cutting: QUIET,
  divided: QUIET,
  seed_saved: QUIET,
}

export const reactionFor = (care: CareAction, reduced = reducedMotion()) =>
  reduced && REACTIONS[care] !== QUIET ? SHEEN : REACTIONS[care]

const fall = (t: number, rate: number) => Math.exp(-rate * t)
const bell = (k: number) => (k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k) ** 2)
const clamp = THREE.MathUtils.clamp

// Each motion writes the plant's pose at time t and says how long it lasts.
const MOTIONS: Record<Motion, { life: number; at: (t: number, pose: Pose) => void }> = {
  bounce: {
    life: 1.2,
    at(t, { gain, lift, nod }) {
      lift.value = 1 + 0.09 * fall(t, 5) * Math.sin(12 * t)
      nod.value = 0.045 * fall(t, 3.2) * Math.sin(9 * t)
      gain.value = 1 + (1 - t / 1.2) ** 2
    },
  },
  nod: {
    life: 1.2,
    at(t, { gain, nod }) {
      nod.value = 0.06 * fall(t, 3.5) * Math.sin(7 * t)
      gain.value = 1 + 0.4 * (1 - t / 1.2) ** 2
    },
  },
  stretch: {
    life: 1.1,
    at(t, { lift }) {
      lift.value = 1 + 0.06 * Math.sin(Math.PI * (t / 1.1) ** 0.6)
    },
  },
}

type Spark = { x: number; y: number; z: number; delay: number; span: number; rise: number }

const GLINTS: Record<Glint, { count: number; color: number; size: number; life: number }> = {
  drops: { count: 12, color: 0xe2f5ff, size: 0.26, life: 1.3 },
  motes: { count: 7, color: 0xe9f2a0, size: 0.14, life: 1.7 },
  sparkle: { count: 1, color: 0xfff6d8, size: 0.6, life: 0.9 },
  pulse: { count: 1, color: 0xffb35c, size: 1.9, life: 1.6 },
}

const SHEEN_LIFE = { motion: 1.6, reduced: 1.2 }

function texture(paint: (x: number, y: number) => number) {
  const side = 32
  const data = new Uint8Array(side * side * 4)
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const a = clamp(paint((i + 0.5) / side - 0.5, (j + 0.5) / side - 0.5), 0, 1)
      data.set([255, 255, 255, Math.round(a * 255)], (j * side + i) * 4)
    }
  const map = new THREE.DataTexture(data, side, side)
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

const STAR = texture((x, y) => {
  const r = Math.hypot(x, y) * 2
  const rays = Math.max(Math.exp(-Math.abs(x) * 40) * (1 - Math.abs(y) * 2), Math.exp(-Math.abs(y) * 40) * (1 - Math.abs(x) * 2))
  return Math.max(rays, (1 - r) ** 3)
})
const GLOW = texture((x, y) => (1 - Math.min(1, Math.hypot(x, y) * 2)) ** 2)

const box = new THREE.Box3()
const size = new THREE.Vector3()
const middle = new THREE.Vector3()
const tint = new THREE.Color()

const isPlant = (o: THREE.Object3D) => o.userData.plantId !== undefined

function plantsBox(pot: THREE.Object3D) {
  box.makeEmpty()
  pot.updateWorldMatrix(true, true)
  for (const child of pot.children) if (isPlant(child)) box.expandByObject(child)
  if (box.isEmpty()) box.setFromCenterAndSize(pot.getWorldPosition(middle).setY(middle.y + 0.3), size.setScalar(0.4))
  return box.applyMatrix4(pot.matrixWorld.clone().invert())
}

// Where each glint sits in the pot and when it shows: drops on the upper foliage, motes from the soil, a sparkle on
// the top leaf and a pulse at the heart of the plant.
function sparks(glint: Glint, bounds: THREE.Box3, count: number): Spark[] {
  const { min, max } = bounds
  const c = bounds.getCenter(middle)
  const h = max.y - min.y
  const rx = (max.x - min.x) / 2
  const rz = (max.z - min.z) / 2
  const r = (n: number) => {
    const v = Math.sin(n * 91.7) * 43758.5453
    return v - Math.floor(v)
  }
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + r(i + 3)
    if (glint === 'drops') {
      const up = 0.35 + r(i + 5) * 0.6
      const out = Math.sqrt(1 - up * up)
      const [x, y, z] = [c.x + Math.cos(a) * rx * out, c.y + up * h * 0.5, c.z + Math.sin(a) * rz * out]
      return { x, y, z, delay: r(i + 7) * 0.7, span: 0.45, rise: 0 }
    }
    if (glint === 'motes') {
      const [x, y, z] = [c.x + Math.cos(a) * rx * 0.6, min.y + h * 0.2, c.z + Math.sin(a) * rz * 0.6]
      return { x, y, z, delay: r(i + 9) * 0.5, span: 1.1, rise: h * (0.7 + r(i + 11) * 0.5) }
    }
    if (glint === 'sparkle') return { x: c.x + rx * 0.15, y: max.y, z: c.z + rz * 0.25, delay: 0.15, span: 0.6, rise: 0 }
    return { x: c.x, y: c.y, z: c.z, delay: 0.3, span: 1.3, rise: 0 }
  })
}

// The plants in the pot `find` returns react to the care they got. `find` is asked every frame, so the reaction moves
// to a pot model the farm rebuilds mid-reaction. Nothing is allocated per frame, and everything made is disposed when
// it ends.
export function playReaction(find: () => THREE.Object3D | undefined, care: CareAction) {
  const reduced = reducedMotion()
  const reaction = reactionFor(care, reduced)
  const start = find()
  if (reaction === QUIET || !start) return
  const motion = reaction.motion && MOTIONS[reaction.motion]
  const sheenLife = reaction.sheen ? (reduced ? SHEEN_LIFE.reduced : SHEEN_LIFE.motion) : 0
  const glint = reaction.glint && GLINTS[reaction.glint]
  const life = Math.max(motion?.life ?? 0, sheenLife, glint?.life ?? 0)

  const pose: Pose = { gain: { value: 1 }, lift: { value: 1 }, nod: { value: 0 } }
  const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  const originals = new Map<THREE.Material, THREE.Material>()
  const worn: { material: THREE.MeshStandardMaterial; roughness: number }[] = []
  const dresses = Boolean(motion || reaction.sheen)
  const wear = (o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial) || originals.has(o.material)) return
    let copy = copies.get(o.material)
    if (!copy) {
      copy = posed(o.material, pose)
      copy.emissive.set(0xfff6e2)
      copy.emissiveIntensity = 0
      copies.set(o.material, copy)
      originals.set(copy, o.material)
      worn.push({ material: copy, roughness: copy.roughness })
    }
    o.material = copy
  }
  const undress = (o: THREE.Object3D) => {
    if (o instanceof THREE.Mesh) o.material = originals.get(o.material) ?? o.material
  }
  const each = (pot: THREE.Object3D, visit: (o: THREE.Object3D) => void) => {
    for (const child of pot.children) if (isPlant(child)) child.traverse(visit)
  }

  const effect = new THREE.Group()
  let points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null
  let seeds: Spark[] = []
  if (glint && reaction.glint) {
    const bounds = plantsBox(start)
    const height = bounds.getSize(size).y
    seeds = sparks(reaction.glint, bounds, glint.count)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(glint.count * 3), 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(glint.count * 3), 3))
    const across = Math.max(bounds.max.x - bounds.min.x, height)
    const material = new THREE.PointsMaterial({
      size: glint.size * (reaction.glint === 'pulse' ? across : Math.max(0.6, height)),
      map: reaction.glint === 'pulse' ? GLOW : STAR,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    points = new THREE.Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = 3
    effect.add(points)
  }
  tint.set(glint?.color ?? 0xffffff)

  const finish = () => {
    const pot = find()
    if (pot) each(pot, undress)
    effect.removeFromParent()
    for (const { material } of worn) material.dispose()
    points?.geometry.dispose()
    points?.material.dispose()
  }

  play((t) => {
    const pot = find()
    if (t >= life || !pot) {
      finish()
      return false
    }
    if (effect.parent !== pot) pot.add(effect)
    if (dresses) each(pot, wear)
    if (motion && t < motion.life) motion.at(t, pose)
    else {
      pose.gain.value = 1
      pose.lift.value = 1
      pose.nod.value = 0
    }
    if (reaction.sheen) {
      const s = Math.min(1, t / 0.2) * Math.max(0, 1 - t / sheenLife) ** 2
      for (const { material, roughness } of worn) {
        material.emissiveIntensity = 0.08 * s
        material.roughness = THREE.MathUtils.lerp(roughness, 0.18, s)
      }
    }
    if (points) {
      const position = points.geometry.attributes.position
      const color = points.geometry.attributes.color
      for (let i = 0; i < seeds.length; i++) {
        const { x, y, z, delay, span, rise } = seeds[i]
        const k = (t - delay) / span
        const eased = 1 - (1 - clamp(k, 0, 1)) ** 2
        position.setXYZ(i, x + Math.sin(k * 5 + i) * rise * 0.08, y + rise * eased, z)
        const b = bell(k)
        color.setXYZ(i, tint.r * b, tint.g * b, tint.b * b)
      }
      position.needsUpdate = true
      color.needsUpdate = true
    }
    return true
  })
}
