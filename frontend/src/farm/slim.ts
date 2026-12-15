import { MeshoptSimplifier } from 'meshoptimizer/simplifier'
import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { SHADOW_ONLY } from '../world/light'

await MeshoptSimplifier.ready

// How far, in world units, slimming may move a surface: under half a pixel at the closest the farm camera comes.
export const VIEW_ERROR = 0.003
// How far a shadow's outline may stray: half a texel of the shadow map over the largest farm.
export const SHADOW_ERROR = 0.02

function compacted(welded: THREE.BufferGeometry, kept: Uint32Array, names: string[]) {
  const [remap, count] = MeshoptSimplifier.compactMesh(kept)
  const geometry = new THREE.BufferGeometry()
  for (const name of names) {
    const source = welded.getAttribute(name)
    const out = new Float32Array(count * source.itemSize)
    remap.forEach((to, from) => {
      if (to < count) for (let k = 0; k < source.itemSize; k++) out[to * source.itemSize + k] = source.getComponent(from, k)
    })
    geometry.setAttribute(name, new THREE.BufferAttribute(out, source.itemSize))
  }
  geometry.setIndex(new THREE.BufferAttribute(kept, 1))
  return geometry
}

// `source` with the triangles it does not need collapsed away, every attribute kept: edges fold only while the surface
// moves less than `error`, in the geometry's own units, and the normals barely turn, so silhouettes, creases and
// shading stay as built. Flat faces cut into many triangles come down to a few.
export function slim(source: THREE.BufferGeometry, error = VIEW_ERROR) {
  const welded = mergeVertices(source, 1e-5)
  const [kept] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(welded.index?.array ?? []),
    Float32Array.from(welded.getAttribute('position').array),
    3,
    Float32Array.from(welded.getAttribute('normal').array),
    3,
    [0.5, 0.5, 0.5],
    null,
    0,
    error,
    ['ErrorAbsolute'],
  )
  return compacted(welded, kept, Object.keys(welded.attributes))
}

// The shape `source` casts into the shadow map: welded into one surface whatever its normals, simplified until it
// strays `error` from the original and with the bits too small to show pruned away, positions only.
// A skinned source keeps its bones, so its outline takes every pose it does.
const CAST = ['position', 'skinIndex', 'skinWeight']
export function outline(source: THREE.BufferGeometry, error = SHADOW_ERROR) {
  const shape = new THREE.BufferGeometry().setIndex(source.index)
  for (const name of CAST) if (source.hasAttribute(name)) shape.setAttribute(name, source.getAttribute(name))
  const welded = mergeVertices(shape, 1e-4)
  const positions = Float32Array.from(welded.getAttribute('position').array)
  const [kept] = MeshoptSimplifier.simplify(Uint32Array.from(welded.index?.array ?? []), positions, 3, 0, error, ['ErrorAbsolute', 'Prune'])
  return compacted(welded, kept, Object.keys(welded.attributes))
}

// Hands `mesh`'s shadow to a twin drawn from `shape` on the layer only the sun's shadow camera sees, sharing its
// placements, so the view draws the full mesh and the shadow pass the cheap one.
export function shadowTwin(mesh: THREE.InstancedMesh, shape: THREE.BufferGeometry) {
  const twin = new THREE.InstancedMesh(shape, mesh.material, 0)
  twin.instanceMatrix = mesh.instanceMatrix
  twin.count = mesh.count
  twin.name = `${mesh.name}-shadow`
  twin.layers.set(SHADOW_ONLY)
  twin.castShadow = true
  mesh.castShadow = false
  return twin
}

// The layers the view draws a part with a far version on: its own geometry up close and the far one zoomed out.
export const NEAR_ONLY = 2
export const FAR_ONLY = 3
// The zoom, as a multiple of the nearest, past which the view draws far versions. Coming back in, it keeps them to a
// tenth inside it, so a view resting on the line never flickers between the two.
export const FAR_ZOOM = 4.5
const BACK = 0.9

// Hands `mesh`'s view at a distance to a twin drawn from `far`, sharing its placements and colours, so each zoom draws
// one of the two and never both. Call it once the colours are set.
export function farTwin(mesh: THREE.InstancedMesh, far: THREE.BufferGeometry) {
  const twin = new THREE.InstancedMesh(far, mesh.material, 0)
  twin.instanceMatrix = mesh.instanceMatrix
  twin.instanceColor = mesh.instanceColor
  twin.count = mesh.count
  twin.name = `${mesh.name}-far`
  twin.receiveShadow = mesh.receiveShadow
  twin.layers.set(FAR_ONLY)
  mesh.layers.set(NEAR_ONLY)
  return twin
}

// Has `camera` draw the near or the far versions for `zoom`.
export function tierFor(camera: THREE.Camera, zoom: number) {
  const far = zoom > FAR_ZOOM * (camera.layers.isEnabled(FAR_ONLY) ? BACK : 1)
  camera.layers.enable(far ? FAR_ONLY : NEAR_ONLY)
  camera.layers.disable(far ? NEAR_ONLY : FAR_ONLY)
}

// The same for a single mesh: the twin rides as its child, so it follows every pose the mesh takes.
export function shadowChild(mesh: THREE.Mesh, shape: THREE.BufferGeometry) {
  const twin = mesh instanceof THREE.SkinnedMesh ? new THREE.SkinnedMesh(shape, mesh.material) : new THREE.Mesh(shape, mesh.material)
  if (twin instanceof THREE.SkinnedMesh && mesh instanceof THREE.SkinnedMesh) twin.bind(mesh.skeleton, mesh.bindMatrix)
  twin.frustumCulled = mesh.frustumCulled
  twin.layers.set(SHADOW_ONLY)
  twin.castShadow = true
  mesh.castShadow = false
  mesh.add(twin)
}
