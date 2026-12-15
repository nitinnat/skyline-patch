import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// Collapses edges into kept vertices while the surface moves less than `error` (model units) and the normals barely
// change, so creases, seams and shading stay where the sculpt put them. Runs at bake time only.
export async function slim(source: THREE.BufferGeometry, error: number) {
  await MeshoptSimplifier.ready
  const merged = mergeVertices(source, 1e-5)
  const positions = new Float32Array(merged.attributes.position.array)
  const normals = new Float32Array(merged.attributes.normal.array)
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(merged.index?.array ?? []),
    positions,
    3,
    normals,
    3,
    [0.5, 0.5, 0.5],
    null,
    0,
    error,
    ['ErrorAbsolute'],
  )
  const [remap, count] = MeshoptSimplifier.compactMesh(kept)
  const outPositions = new Float32Array(count * 3)
  const outNormals = new Float32Array(count * 3)
  remap.forEach((to, from) => {
    if (to >= count) return
    outPositions.set(positions.subarray(from * 3, from * 3 + 3), to * 3)
    outNormals.set(normals.subarray(from * 3, from * 3 + 3), to * 3)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(outPositions, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3))
  g.setIndex(new THREE.BufferAttribute(kept, 1))
  return g
}
