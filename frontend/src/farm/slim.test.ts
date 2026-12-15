import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { expect, test } from 'vitest'
import { SHADOW_ONLY } from '../world/light'
import { FAR_ONLY, FAR_ZOOM, farTwin, NEAR_ONLY, outline, SHADOW_ERROR, shadowChild, shadowTwin, slim, tierFor, VIEW_ERROR } from './slim'

const triangles = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? geometry.getAttribute('position').count) / 3
const boxOf = (geometry: THREE.BufferGeometry) => new THREE.Box3().setFromObject(new THREE.Mesh(geometry))

// The farthest any of `points` lies from the surface of `geometry`.
function farthest(points: THREE.BufferGeometry, geometry: THREE.BufferGeometry) {
  const index = geometry.index?.array ?? []
  const position = geometry.getAttribute('position')
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const triangle = new THREE.Triangle()
  const point = new THREE.Vector3()
  const closest = new THREE.Vector3()
  let worst = 0
  for (let i = 0; i < points.getAttribute('position').count; i++) {
    point.fromBufferAttribute(points.getAttribute('position'), i)
    let best = Infinity
    for (let t = 0; t < index.length; t += 3) {
      corners.forEach((corner, k) => corner.fromBufferAttribute(position, index[t + k]))
      triangle.set(corners[0], corners[1], corners[2]).closestPointToPoint(point, closest)
      best = Math.min(best, closest.distanceTo(point))
    }
    worst = Math.max(worst, best)
  }
  return worst
}

test('a flat face cut into many triangles slims to two, keeping its colours and its shape', () => {
  const plane = new THREE.PlaneGeometry(1, 1, 8, 8)
  plane.setAttribute('color', new THREE.Float32BufferAttribute(new Array(plane.getAttribute('position').count * 3).fill(0.5), 3))

  const slimmed = slim(plane)

  expect(triangles(slimmed)).toBe(2)
  expect(Object.keys(slimmed.attributes).sort()).toEqual(['color', 'normal', 'position', 'uv'])
  expect(boxOf(slimmed)).toEqual(boxOf(plane))
})

test('a rounded post loses the triangles its flat sides do not need and keeps its surface within a fraction of a pixel', () => {
  const post = new RoundedBoxGeometry(0.12, 0.8, 0.12, 3, 0.025)

  const slimmed = slim(post.clone())

  expect(triangles(slimmed)).toBeLessThan(triangles(post) / 2)
  expect(farthest(post, slimmed)).toBeLessThan(VIEW_ERROR)
})

test('a curved surface with nothing to spare keeps its silhouette', () => {
  const sphere = new THREE.SphereGeometry(0.5, 16, 12)

  const slimmed = slim(sphere.clone())

  expect(farthest(sphere, slimmed)).toBeLessThan(VIEW_ERROR)
  expect(boxOf(slimmed).getSize(new THREE.Vector3()).distanceTo(boxOf(sphere).getSize(new THREE.Vector3()))).toBeLessThan(VIEW_ERROR)
})

test("a shadow's outline is coarser, within the shadow error, positions only, and drops specks too small to cast", () => {
  const crown = new THREE.SphereGeometry(0.9, 16, 12)
  const speck = new THREE.IcosahedronGeometry(0.004, 0).translate(2, 0, 0)
  const shape = mergeGeometries([crown.toNonIndexed(), speck].map((part) => part.deleteAttribute('uv')))

  const cast = outline(shape)

  expect(Object.keys(cast.attributes)).toEqual(['position'])
  expect(triangles(cast)).toBeLessThan(triangles(crown))
  expect(farthest(crown, cast)).toBeLessThan(SHADOW_ERROR)
  expect(boxOf(cast).max.x).toBeLessThan(1)
})

test('a shadow twin casts in place of its mesh from the shadow-only layer, sharing its placements', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 3)
  mesh.name = 'hedge'
  mesh.count = 2
  mesh.castShadow = true
  const shape = new THREE.BoxGeometry()

  const twin = shadowTwin(mesh, shape)

  expect(mesh.castShadow).toBe(false)
  expect(twin.castShadow).toBe(true)
  expect(twin.name).toBe('hedge-shadow')
  expect(twin.geometry).toBe(shape)
  expect(twin.instanceMatrix).toBe(mesh.instanceMatrix)
  expect(twin.count).toBe(2)
  expect(twin.layers.mask).toBe(1 << SHADOW_ONLY)
})

test('a far twin draws in place of its mesh from the far layer, sharing its placements and colours', () => {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 3)
  mesh.name = 'hedge'
  mesh.count = 2
  mesh.setColorAt(0, new THREE.Color('green'))
  const far = new THREE.BoxGeometry()

  const twin = farTwin(mesh, far)

  expect(twin.name).toBe('hedge-far')
  expect(twin.geometry).toBe(far)
  expect([twin.material, twin.instanceMatrix, twin.instanceColor, twin.count]).toEqual([mesh.material, mesh.instanceMatrix, mesh.instanceColor, 2])
  expect([mesh.layers.mask, twin.layers.mask]).toEqual([1 << NEAR_ONLY, 1 << FAR_ONLY])
})

test('the view draws the far versions past the far zoom, and the near ones again only a tenth inside it', () => {
  const camera = new THREE.PerspectiveCamera()
  const near = new THREE.Object3D()
  near.layers.set(NEAR_ONLY)
  const shown = (zoom: number) => {
    tierFor(camera, zoom)
    return camera.layers.test(near.layers) ? 'near' : 'far'
  }

  expect([1, 2.5, FAR_ZOOM].map(shown)).toEqual(['near', 'near', 'near'])
  expect([FAR_ZOOM * 1.01, FAR_ZOOM * 0.95, FAR_ZOOM * 0.91, FAR_ZOOM * 0.89, FAR_ZOOM * 0.95].map(shown)).toEqual(['far', 'far', 'far', 'near', 'near'])
  expect(camera.layers.isEnabled(0)).toBe(true)
})

test('a skinned mesh casts its shadow from a slimmer twin on its own skeleton, so the shadow takes every pose', () => {
  const geometry = new THREE.CylinderGeometry(0.1, 0.1, 1, 24, 24)
  const { count } = geometry.getAttribute('position')
  const indices = new Uint16Array(count * 4)
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    indices[i * 4] = geometry.getAttribute('position').getY(i) > 0 ? 1 : 0
    weights[i * 4] = 1
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
  const bones = [new THREE.Bone(), new THREE.Bone()]
  bones[0].add(bones[1])
  const mesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial())
  mesh.add(bones[0])
  mesh.bind(new THREE.Skeleton(bones))
  mesh.castShadow = true

  const shape = outline(geometry, 0.01)
  shadowChild(mesh, shape)

  const twin = mesh.children.find((child) => child instanceof THREE.SkinnedMesh)
  expect(triangles(shape)).toBeLessThan(triangles(geometry) / 4)
  expect(Object.keys(shape.attributes).sort()).toEqual(['position', 'skinIndex', 'skinWeight'])
  expect(twin?.skeleton).toBe(mesh.skeleton)
  expect(twin?.layers.isEnabled(SHADOW_ONLY)).toBe(true)
  expect(twin?.castShadow).toBe(true)
  expect(mesh.castShadow).toBe(false)
  const above = Array.from({ length: shape.getAttribute('position').count }, (_, i) => i).filter((i) => shape.getAttribute('position').getY(i) > 0.01)
  expect(above.length).toBeGreaterThan(0)
  for (const i of above) expect(shape.getAttribute('skinIndex').getX(i), 'each kept vertex follows the bone it did').toBe(1)
})
