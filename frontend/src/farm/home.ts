import * as THREE from 'three'
import { play, reducedMotion, spring } from '../world/motion'
import type { SunPhase } from '../world/sun'

// The cottage the farm draws. A bought upgrade is `held` back from the next farm until its reward moment comes up,
// then `building` plays the moment, and the cottage is drawn whole at the new level once it has settled.
export type HomeState =
  | { kind: 'shown'; level: number }
  | { kind: 'held'; level: number }
  | { kind: 'building'; level: number; to: number }

export type HomeEvent = { type: 'farm'; level: number } | { type: 'hold' } | { type: 'show'; level: number } | { type: 'built' }

export function homeStep(state: HomeState, event: HomeEvent): HomeState {
  switch (event.type) {
    case 'farm':
      return state.kind === 'shown' ? { kind: 'shown', level: event.level } : state
    case 'hold':
      return state.kind === 'shown' ? { kind: 'held', level: state.level } : state
    case 'show':
      return state.kind !== 'building' && event.level > state.level ? { kind: 'building', level: state.level, to: event.level } : state
    case 'built':
      return state.kind === 'building' ? { kind: 'shown', level: state.to } : state
  }
}

export const COLD_F = 50

export const lanternLit = (sun: SunPhase | undefined) => sun !== undefined && sun.phase !== 'day'

// The hearth is lit on cold days and every night; the chimney smokes and the windows glow warm while it is.
export const fireLit = (sun: SunPhase | undefined, temperatureF: number | null) =>
  sun?.phase === 'night' || (temperatureF !== null && temperatureF < COLD_F)

const PUFFS = 9
const RISE_S = 7
const puff = new THREE.IcosahedronGeometry(0.16, 1)
const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const turn = new THREE.Quaternion()
const size = new THREE.Vector3()

// Soft puffs that leave the chimney pot one after another, swell and lean downwind as they rise, and thin away. The
// smoke fades in and out with the fire.
export function chimneySmoke(top: THREE.Vector3) {
  const material = new THREE.MeshStandardMaterial({ color: 0xe9e6e1, roughness: 1, transparent: true, opacity: 0, depthWrite: false })
  const mesh = new THREE.InstancedMesh(puff, material, PUFFS)
  mesh.name = 'chimney-smoke'
  mesh.position.copy(top)
  mesh.frustumCulled = false
  mesh.castShadow = false
  let time = 0
  let amount = 0
  const place = () => {
    for (let k = 0; k < PUFFS; k++) {
      const t = (time / RISE_S + k / PUFFS) % 1
      at.set(t * 0.9 + Math.sin(time * 0.7 + k) * 0.05 * t, t * 1.9, Math.sin(time * 0.5 + k * 1.7) * 0.08 * t)
      const s = (0.35 + t * 1.5) * Math.min(1, t * 6) * (1 - t * t)
      mesh.setMatrixAt(k, matrix.compose(at, turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, k * 1.3 + t), size.setScalar(s)))
    }
    mesh.instanceMatrix.needsUpdate = true
  }
  place()
  return {
    mesh,
    tick(dt: number, lit: boolean) {
      amount = THREE.MathUtils.clamp(amount + (lit ? dt : -dt) / 2, 0, 1)
      mesh.visible = amount > 0
      material.opacity = 0.55 * amount
      if (!mesh.visible) return
      time += reducedMotion() ? dt * 0.3 : dt
      place()
    },
    dispose() {
      mesh.removeFromParent()
      mesh.dispose()
      material.dispose()
    },
  }
}

const DUST = 14
const DUST_S = 1.1

// Puffs of building dust kicked out along the ground and up around where the new part goes.
export function playDust(parent: THREE.Object3D, box: THREE.Box3) {
  const material = new THREE.MeshStandardMaterial({ color: 0xd9ccb4, roughness: 1, transparent: true, depthWrite: false })
  const mesh = new THREE.InstancedMesh(puff, material, DUST)
  mesh.name = 'dust'
  mesh.frustumCulled = false
  parent.add(mesh)
  const middle = box.getCenter(new THREE.Vector3())
  const reach = box.getSize(new THREE.Vector3()).multiplyScalar(0.5)
  const seeds = Array.from({ length: DUST }, (_, k) => ({
    angle: (k / DUST) * Math.PI * 2,
    y: box.min.y + ((k * 5) % 7) / 7 * reach.y * 2,
    out: 0.5 + ((k * 3) % 5) / 10,
  }))
  play((t) => {
    if (t >= DUST_S) {
      mesh.removeFromParent()
      mesh.dispose()
      material.dispose()
      return false
    }
    const k = t / DUST_S
    const out = 1 - (1 - k) ** 3
    seeds.forEach(({ angle, y, out: far }, i) => {
      at.set(
        middle.x + Math.cos(angle) * (reach.x * 0.6 + out * far),
        y + out * 0.5,
        middle.z + Math.sin(angle) * (reach.z * 0.6 + out * far * 0.6) + 0.2,
      )
      mesh.setMatrixAt(i, matrix.compose(at, turn.identity(), size.setScalar(0.6 + out * 1.4)))
    })
    mesh.instanceMatrix.needsUpdate = true
    material.opacity = 0.7 * (1 - k)
    return true
  })
}

const RAISE_DELAY = 0.45
const RAISE_S = 1.2
export const BUILD_S = RAISE_DELAY + RAISE_S

// The new part settles in from a little small and high with a spring, from the middle of its base.
export function playRaise(part: THREE.Object3D, done: () => void) {
  const box = new THREE.Box3().setFromObject(part)
  const foot = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2)
  const pivot = new THREE.Group()
  pivot.position.copy(foot)
  part.position.sub(foot)
  part.parent?.add(pivot)
  pivot.add(part)
  pivot.visible = false
  const stop = play((t) => {
    const k = Math.max(0, t - RAISE_DELAY)
    pivot.visible = t >= RAISE_DELAY
    if (k >= RAISE_S) {
      pivot.removeFromParent()
      done()
      return false
    }
    const s = spring(k, 11, 6)
    pivot.scale.setScalar(0.55 + 0.45 * s)
    pivot.position.y = foot.y + (1 - s) * 0.4
    return true
  })
  return () => {
    stop()
    pivot.removeFromParent()
  }
}
