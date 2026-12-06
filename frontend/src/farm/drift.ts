import * as THREE from 'three'
import { reducedMotion } from '../world/motion'
import { hash, rng } from '../world/plants/kit'

export interface Source {
  x: number
  z: number
  scale: number
}

export interface DriftOptions {
  shape: 'leaf' | 'petal'
  colors: readonly number[]
  falling: number
  resting: number
  size: number
  spots: { x: number; y: number }[]
  scattered: number
  onGround: (x: number, z: number) => boolean
}

const OUTLINES = { leaf: 0.42, petal: 0.62 }

function flake(shape: DriftOptions['shape']) {
  const width = OUTLINES[shape]
  const outline = new THREE.Shape()
  outline.moveTo(0, -0.5)
  outline.quadraticCurveTo(width, -0.15, 0, 0.5)
  outline.quadraticCurveTo(-width, -0.15, 0, -0.5)
  const geometry = new THREE.ShapeGeometry(outline, 5)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) position.setZ(i, 0.6 * position.getX(i) ** 2 - 0.08 * position.getY(i))
  geometry.computeVertexNormals()
  return geometry.rotateX(-Math.PI / 2)
}

const cycleNoise = (i: number, n: number, salt: number) => {
  const v = Math.sin(i * 12.9898 + n * 78.233 + salt * 37.719) * 43758.5453
  return v - Math.floor(v)
}

const matrix = new THREE.Matrix4()
const where = new THREE.Vector3()
const turn = new THREE.Quaternion()
const tumble = new THREE.Euler()
const size = new THREE.Vector3()
const tint = new THREE.Color()

// Leaves or petals drifting down from the trees that shed them and lying where they fell: one instanced mesh, the
// falling ones first so only they are rewritten each frame. With reduced motion nothing falls; only the fallen lie.
export function buildDrift(
  sources: Source[],
  { shape, colors, falling, resting, size: flakeSize, spots, scattered, onGround }: DriftOptions,
) {
  const random = rng(hash(`drift:${shape}:${sources.length}`))
  const airborne = reducedMotion() ? 0 : falling
  const material = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide })
  const mesh = new THREE.InstancedMesh(flake(shape), material, airborne + resting + scattered)
  mesh.name = `drift-${shape}`
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  const colour = (i: number) =>
    mesh.setColorAt(i, tint.setHex(colors[Math.floor(random() * colors.length)]).multiplyScalar(0.85 + random() * 0.3))
  const flyers = Array.from({ length: airborne }, (_, i) => {
    colour(i)
    const from = sources[Math.floor(random() * sources.length)]
    return { from, phase: random(), speed: 0.11 + random() * 0.06, spin: 0.8 + random() * 1.6 }
  })
  let lying = airborne
  const lie = (at: THREE.Vector3) => {
    tumble.set((random() - 0.5) * 0.5, random() * Math.PI * 2, (random() - 0.5) * 0.5)
    mesh.setMatrixAt(lying, matrix.compose(at, turn.setFromEuler(tumble), size.setScalar(flakeSize * (0.75 + random() * 0.5))))
    colour(lying++)
  }
  for (let i = 0; i < resting * 3 && lying < airborne + resting; i++) {
    const { x, z, scale } = sources[Math.floor(random() * sources.length)]
    const angle = random() * Math.PI * 2
    const reach = (0.3 + Math.sqrt(random()) * 2.4) * scale
    const at = where.set(x + Math.cos(angle) * reach, 0.012 + random() * 0.012, z + Math.sin(angle) * reach)
    if (onGround(at.x, at.z)) lie(at)
  }
  for (let i = 0; i < scattered && spots.length; i++) {
    const { x, y } = spots[Math.floor(random() * spots.length)]
    lie(where.set(x + random(), 0.012 + random() * 0.012, y + random()))
  }
  mesh.count = lying

  const drift = {
    mesh,
    tick(time: number) {
      if (!airborne) return
      for (let i = 0; i < airborne; i++) {
        const { from, phase, speed, spin } = flyers[i]
        const cycle = time * speed + phase
        const k = cycle - Math.floor(cycle)
        const n = Math.floor(cycle)
        const top = (1.7 + cycleNoise(i, n, 1) * 1.1) * from.scale
        const sway = Math.sin(time * 1.7 + phase * 20) * 0.3
        where.set(
          from.x + (cycleNoise(i, n, 2) - 0.5) * 1.6 * from.scale + k * 0.9 + sway,
          top * (1 - k) + 0.02,
          from.z + (cycleNoise(i, n, 3) - 0.5) * 1.6 * from.scale + k * 0.35 + sway * 0.4,
        )
        tumble.set(time * spin + phase * 9, time * spin * 0.7, Math.sin(time * 2.1 + phase * 7) * 0.9)
        const grow = Math.min(1, k / 0.06, (1 - k) / 0.03) * flakeSize
        mesh.setMatrixAt(i, matrix.compose(where, turn.setFromEuler(tumble), size.setScalar(grow)))
      }
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, airborne * 16)
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      material.dispose()
      mesh.dispose()
    },
  }
  drift.tick(0)
  return drift
}

export type Drift = ReturnType<typeof buildDrift>
