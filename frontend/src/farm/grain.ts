import * as THREE from 'three'
import { play } from '../world/motion'
import { hash, rng } from '../world/plants/kit'

const GRAINS = 28
const FLIGHT = 0.45
const LIES = 6
const FADE = 1.5
const SPREAD = 0.22
const COLORS = [0xd9b36a, 0xc99a4e, 0xe6c88a]

const kernel = new THREE.SphereGeometry(1, 6, 4)
const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const turn = new THREE.Quaternion()
const tumble = new THREE.Euler()
const size = new THREE.Vector3(0.018, 0.01, 0.012)

// Where his throwing hand lets go, ahead of him at hip height.
const HAND = { ahead: 0.3, up: 0.85 }

// Handfuls of grain thrown from his hand at the given moments, arcing down onto the ground around `to` and lying there
// a while for the hens before they fade.
export function playGrain(scene: THREE.Object3D, hero: THREE.Object3D, to: { x: number; z: number }, tosses: number[]) {
  const random = rng(hash(`grain:${to.x.toFixed(2)},${to.z.toFixed(2)}`))
  const material = new THREE.MeshStandardMaterial({ roughness: 0.85, transparent: true })
  const mesh = new THREE.InstancedMesh(kernel, material, GRAINS)
  mesh.frustumCulled = false
  mesh.count = 0
  const color = new THREE.Color()
  const grains = Array.from({ length: GRAINS }, (_, i) => {
    const angle = random() * Math.PI * 2
    const out = SPREAD * Math.sqrt(random())
    mesh.setColorAt(i, color.setHex(COLORS[i % COLORS.length]))
    return {
      leaves: tosses[i % tosses.length] + random() * 0.08,
      from: new THREE.Vector3(),
      to: new THREE.Vector3(to.x + Math.cos(angle) * out, 0.02, to.z + Math.sin(angle) * out),
      spin: random() * Math.PI,
    }
  })
  scene.add(mesh)
  const end = Math.max(...tosses) + LIES
  play((t) => {
    if (t >= end) {
      scene.remove(mesh)
      mesh.dispose()
      material.dispose()
      return false
    }
    material.opacity = Math.min(1, (end - t) / FADE)
    let shown = 0
    for (const grain of grains) {
      const flown = (t - grain.leaves) / FLIGHT
      if (flown < 0) {
        const { position, rotation } = hero
        grain.from.set(position.x + Math.sin(rotation.y) * HAND.ahead, position.y + HAND.up, position.z + Math.cos(rotation.y) * HAND.ahead)
        continue
      }
      const k = Math.min(1, flown)
      at.lerpVectors(grain.from, grain.to, k)
      at.y += Math.sin(Math.PI * k) * 0.35
      turn.setFromEuler(tumble.set(grain.spin + k * 6, grain.spin, 0))
      mesh.setMatrixAt(shown++, matrix.compose(at, turn, size))
    }
    mesh.count = shown
    mesh.instanceMatrix.needsUpdate = true
    return true
  })
}
