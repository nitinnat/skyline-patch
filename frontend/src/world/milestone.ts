import * as THREE from 'three'
import type { Celebrated } from '../api/types'
import { play, reducedMotion, spring } from './motion'

const PIECES: Record<Celebrated, number[]> = {
  first_flower: [0xffb3c7, 0xfff1d6, 0xff8fb0, 0xf7d36b],
  first_fruit: [0xe8533a, 0xf5a33b, 0xffcf4d, 0x8fd14f],
  first_harvest: [0x8fd14f, 0x5fae3f, 0xffcf4d, 0xd98a3a],
}

const petalGeo = new THREE.SphereGeometry(1, 8, 6).scale(1, 0.32, 0.62)
const fruitGeo = new THREE.IcosahedronGeometry(1, 1)
const haloGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2)
const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const turn = new THREE.Quaternion()
const euler = new THREE.Euler()
const size = new THREE.Vector3()

const rand = (seed: number) => {
  const n = Math.sin(seed * 57.3) * 43758.5453
  return n - Math.floor(n)
}

// A plant's first flower or fruit: it gives a happy hop, and petals or little fruit fountain up from its top and drift
// down around it while a gold halo opens on the soil.
export function playMilestone(plant: THREE.Object3D, kind: Celebrated) {
  const parent = plant.parent
  if (!parent) return
  const reduced = reducedMotion()
  const life = reduced ? 0.7 : 1.8
  const count = reduced ? 10 : 40
  const height = Math.max(0.3, new THREE.Box3().setFromObject(plant).getSize(size).y)
  const base = plant.scale.clone()
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
  const pieces = new THREE.InstancedMesh(kind === 'first_flower' ? petalGeo : fruitGeo, material, count)
  const colors = PIECES[kind]
  for (let i = 0; i < count; i++) pieces.setColorAt(i, new THREE.Color(colors[i % colors.length]))
  pieces.frustumCulled = false
  const haloMaterial = new THREE.MeshBasicMaterial({
    color: 0xffe08a,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const halo = new THREE.Mesh(haloGeo, haloMaterial)
  halo.position.y = 0.05
  const moment = new THREE.Group().add(pieces, halo)
  moment.position.copy(plant.position)
  parent.add(moment)
  const seeds = Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + rand(i + 3),
    out: Math.max(height, 0.8) * (0.5 + rand(i + 5) * 0.6),
    up: height * (1.3 + rand(i + 7) * 1.0),
    delay: rand(i + 9) * 0.18,
    tumble: 2 + rand(i + 11) * 4,
  }))
  // Big enough to read from the farm's usual zoom, where a pot is a few dozen pixels across.
  const piece = (kind === 'first_flower' ? 0.13 : 0.1) * Math.max(height, 0.8)
  play((t) => {
    if (t >= life) {
      plant.scale.copy(base)
      parent.remove(moment)
      pieces.dispose()
      material.dispose()
      haloMaterial.dispose()
      return false
    }
    if (!reduced) {
      const hop = 1 + 0.12 * Math.exp(-5 * t) * Math.sin(12 * t)
      plant.scale.set(base.x / Math.sqrt(hop), base.y * hop, base.z / Math.sqrt(hop))
    }
    seeds.forEach(({ angle, out, up, delay, tumble }, i) => {
      const k = Math.max(0, (t - delay) / (life - delay))
      const rise = reduced ? 0.6 : up * k - 1.6 * height * k * k
      const reach = out * (reduced ? 0.7 : spring(k * 1.4, 6, 4))
      at.set(Math.cos(angle) * reach, height * 0.75 + rise, Math.sin(angle) * reach)
      const s = piece * Math.min(1, k * 8) * (1 - k * 0.4)
      turn.setFromEuler(euler.set(t * tumble, angle + t * tumble * 0.6, t * tumble * 0.4))
      pieces.setMatrixAt(i, matrix.compose(at, turn, size.setScalar(s)))
    })
    pieces.instanceMatrix.needsUpdate = true
    material.opacity = Math.min(1, (life - t) / (life * 0.3))
    const open = 1 - (1 - Math.min(1, t / (life * 0.5))) ** 3
    halo.scale.setScalar(height * (0.3 + open * 0.9))
    haloMaterial.opacity = 0.8 * (1 - t / life)
    return true
  })
}
