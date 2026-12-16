import * as THREE from 'three'
import type { Limit } from '../api/types'

// Heat and a hard wind leave a plant flagging, its top sunk and leaning out; a cold night leaves its leaves dull and
// grey. Both are made from the plant's own model, bent or tinted, so a stressed trial is still the same plant.
const SINK = 0.32
const SPREAD = 0.22
const FROST = new THREE.Color('#b9c6c4')
const FROST_MIX = 0.42
const GREY = 0.45

export type StressPose = 'drooped' | 'frosted'

export const poseOf = (limit: Limit | null): StressPose | null => (limit === null ? null : limit === 'cold' ? 'frosted' : 'drooped')

// Sinks and spreads each vertex by how high it sits, so the stem bends over and the base stays put.
function droop(geometry: THREE.BufferGeometry, height: number) {
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    const rise = THREE.MathUtils.clamp(position.getY(i) / height, 0, 1)
    const out = 1 + SPREAD * rise * rise
    position.setXYZ(i, position.getX(i) * out, position.getY(i) * (1 - SINK * rise), position.getZ(i) * out)
  }
  position.needsUpdate = true
}

function frost(geometry: THREE.BufferGeometry) {
  const color = geometry.getAttribute('color')
  const tint = new THREE.Color()
  for (let i = 0; i < color.count; i++) {
    tint.fromBufferAttribute(color, i)
    const grey = tint.r * 0.3 + tint.g * 0.59 + tint.b * 0.11
    tint.lerp(new THREE.Color(grey, grey, grey), GREY).lerp(FROST, FROST_MIX)
    color.setXYZ(i, tint.r, tint.g, tint.b)
  }
  color.needsUpdate = true
}

// A crop's geometries, one per finish, posed in place.
export function pose(parts: Iterable<THREE.BufferGeometry>, posed: StressPose) {
  const all = [...parts]
  if (posed === 'frosted') return all.forEach(frost)
  const height = Math.max(...all.map((geometry) => (geometry.computeBoundingBox(), geometry.boundingBox?.max.y ?? 0)), 1e-3)
  all.forEach((geometry) => {
    droop(geometry, height)
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
  })
}
