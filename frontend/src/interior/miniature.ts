import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { decoration } from '../farm/decorModels'
import { Glow } from '../farm/farmModels'
import { furnitureModel, isFurniture } from '../farm/furnitureModels'
import { isLiving, livingModel } from '../farm/livingModels'
import { isSeasonal, seasonalModel } from '../farm/seasonalModels'

let glow: Glow | null = null

// Only what a matte vertex-coloured finish reads: where, which way it faces and its colour.
function plain(source: THREE.BufferGeometry, matrix?: THREE.Matrix4, color?: THREE.Color) {
  const flat = source.index ? source.toNonIndexed() : source
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', flat.getAttribute('position').clone())
  out.setAttribute('normal', flat.getAttribute('normal').clone())
  const count = out.getAttribute('position').count
  out.setAttribute(
    'color',
    color ? new THREE.Float32BufferAttribute(Array.from({ length: count }, () => color.toArray()).flat(), 3) : flat.getAttribute('color').clone(),
  )
  if (flat !== source) flat.dispose()
  return matrix ? out.applyMatrix4(matrix) : out
}

function shapes(key: string) {
  const baked = isSeasonal(key) ? seasonalModel(key) : isFurniture(key) ? furnitureModel(key) : isLiving(key) ? livingModel(key) : null
  if (baked) return [baked.solid, baked.detail, baked.glass, baked.water, baked.ember].flatMap((layer) => (layer ? [plain(layer)] : []))
  glow ??= new Glow()
  const model = decoration(key, glow)
  model.updateMatrixWorld(true)
  const out: THREE.BufferGeometry[] = []
  model.traverse((part) => {
    if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial && part.layers.isEnabled(0))
      out.push(plain(part.geometry, part.matrixWorld, part.material.vertexColors ? undefined : part.material.color))
  })
  return out
}

// A decoration in small, for a shelf or a display: one geometry coloured as on the farm, its foot on the origin, facing
// south, and at most `size` across or tall.
export function miniature(key: string, size: number) {
  const parts = shapes(key)
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  geometry.computeBoundingBox()
  const box = geometry.boundingBox ?? new THREE.Box3()
  const extent = box.getSize(new THREE.Vector3())
  const centre = box.getCenter(new THREE.Vector3())
  const scale = size / Math.max(extent.x, extent.y, extent.z)
  return geometry.translate(-centre.x, -box.min.y, -centre.z).scale(scale, scale, scale)
}
