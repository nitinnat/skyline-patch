import * as THREE from 'three'
import type { Tiles } from '../api/types'
import { play } from '../world/motion'

export const CLEARING_SECONDS = 3.6

const LEAVES = [0x6fae4a, 0x8fc25a, 0x4e8f3c, 0xc9b64a, 0xa7c76a]

interface Held {
  mesh: THREE.InstancedMesh
  index: number
  at: THREE.Vector3
  turn: THREE.Quaternion
  size: THREE.Vector3
  delay: number
}

export interface Clearing {
  scene: THREE.Object3D
  rect: Tiles
  // Where the gardener bought it from, which the clearing ripples out from, and the way out into the land.
  from: THREE.Vector3
  out: THREE.Vector3
  marker: THREE.Object3D
  decal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  trees: THREE.InstancedMesh[]
  overgrowth: THREE.InstancedMesh[]
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const span = (t: number, start: number, length: number) => Math.min(1, Math.max(0, (t - start) / length))
const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const size = new THREE.Vector3()
const lean = new THREE.Vector3()

// The instances standing on the land, with how long each waits: the farther from where he bought it, the later.
function held(meshes: THREE.InstancedMesh[], { x, y, w, h }: Tiles, from: THREE.Vector3, wait: number) {
  const found: Held[] = []
  const reach = Math.hypot(w, h)
  for (const mesh of meshes)
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix)
      const spot = new THREE.Vector3()
      const turn = new THREE.Quaternion()
      const scale = new THREE.Vector3()
      matrix.decompose(spot, turn, scale)
      if (spot.x < x || spot.x >= x + w || spot.z < y || spot.z >= y + h) continue
      found.push({ mesh, index, at: spot, turn, size: scale, delay: (spot.distanceTo(from) / reach) * wait })
    }
  return found
}

function leafStorm({ x, y, w, h }: Tiles) {
  const count = Math.round(Math.min(220, w * h * 0.8))
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.34), material, count)
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  const motes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), glow, Math.round(count / 2))
  leaves.frustumCulled = motes.frustumCulled = false
  const colour = new THREE.Color()
  for (let i = 0; i < count; i++) leaves.setColorAt(i, colour.setHex(LEAVES[i % LEAVES.length]))
  const seeds = Array.from({ length: count + motes.count }, (_, i) => ({
    x: x + ((Math.sin(i * 12.99) * 0.5 + 0.5) * w),
    z: y + ((Math.sin(i * 78.23) * 0.5 + 0.5) * h),
    rise: 1.4 + (Math.sin(i * 3.1) * 0.5 + 0.5) * 2.2,
    drift: Math.sin(i * 5.7) * 0.8,
    delay: 0.3 + (Math.sin(i * 9.3) * 0.5 + 0.5) * 1.3,
    spin: 2 + (Math.sin(i * 1.3) * 0.5 + 0.5) * 4,
  }))
  const group = new THREE.Group().add(leaves, motes)
  const turn = new THREE.Quaternion()
  const euler = new THREE.Euler()
  const step = (t: number) => {
    seeds.forEach((seed, i) => {
      const k = span(t, seed.delay, 1.5)
      const s = Math.sin(k * Math.PI)
      at.set(seed.x + seed.drift * k + Math.sin(t * 3 + i) * 0.12, 0.15 + seed.rise * (1 - (1 - k) ** 2), seed.z + seed.drift * 0.4 * k)
      if (i < count) leaves.setMatrixAt(i, matrix.compose(at, turn.setFromEuler(euler.set(t * seed.spin, i, t * seed.spin * 0.7)), size.setScalar(s)))
      else motes.setMatrixAt(i - count, matrix.compose(at, turn.identity(), size.setScalar(s * (0.7 + 0.3 * Math.sin(t * 12 + i)))))
    })
    leaves.instanceMatrix.needsUpdate = true
    motes.instanceMatrix.needsUpdate = true
  }
  const dispose = () => {
    group.removeFromParent()
    leaves.dispose()
    motes.dispose()
    leaves.geometry.dispose()
    motes.geometry.dispose()
    material.dispose()
    glow.dispose()
  }
  return { group, step, dispose }
}

// Bought land clears: the rope and stake lift away, the overgrowth sinks into the grass in a ripple from where he
// stood, leaves and motes rise off it, and the trees that walled it off step back into the woods. With reduced motion
// it is cleared at once. Returns how to stop it part way, when the scene it plays in is left.
export function playClearing(clearing: Clearing, reduced: boolean, done: () => void) {
  const { scene, rect, from, out, marker, decal, trees, overgrowth } = clearing
  const growth = held(overgrowth, rect, from, 1.3)
  const standing = held(trees, rect, from, 0.9)
  const moved = [...trees, ...overgrowth]
  const hide = () => {
    marker.visible = false
    decal.visible = false
    for (const { mesh, index } of [...growth, ...standing]) mesh.setMatrixAt(index, matrix.makeScale(0, 0, 0))
    for (const mesh of moved) mesh.instanceMatrix.needsUpdate = true
  }
  if (reduced) {
    hide()
    done()
    return () => {}
  }
  const storm = leafStorm(rect)
  scene.add(storm.group)
  const lift = marker.position.clone()
  const opacity = decal.material.opacity
  const sway = new THREE.Quaternion()
  const stop = play((t) => {
    if (t >= CLEARING_SECONDS) {
      hide()
      storm.dispose()
      done()
      return false
    }
    const up = ease(span(t, 0, 0.75))
    marker.position.set(lift.x, lift.y + 1.6 * up, lift.z)
    marker.scale.setScalar(1 - 0.85 * up)
    decal.material.opacity = opacity * (1 - ease(span(t, 0.5, 2)))
    for (const { mesh, index, at: spot, turn, size: scale, delay } of growth) {
      const k = ease(span(t, 0.35 + delay, 1))
      mesh.setMatrixAt(index, matrix.compose(spot, turn, size.copy(scale).multiplyScalar(1 - k)))
    }
    for (const { mesh, index, at: spot, turn, size: scale, delay } of standing) {
      const k = ease(span(t, 0.9 + delay, 1.4))
      at.copy(spot).addScaledVector(out, 2.2 * k).setY(spot.y - 0.5 * k)
      sway.setFromAxisAngle(lean.set(out.z, 0, -out.x), -0.25 * Math.sin(k * Math.PI)).multiply(turn)
      mesh.setMatrixAt(index, matrix.compose(at, sway, size.copy(scale).multiplyScalar(1 - k)))
    }
    for (const mesh of moved) mesh.instanceMatrix.needsUpdate = true
    storm.step(t)
    return true
  })
  return () => {
    stop()
    storm.dispose()
  }
}
