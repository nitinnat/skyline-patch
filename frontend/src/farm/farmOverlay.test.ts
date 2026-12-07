import * as THREE from 'three'
import { expect, test } from 'vitest'
import type { FarmPot } from '../api/types'
import { demoFarm } from '../test/handlers'
import { FarmOverlay } from './farmOverlay'

const shown = (overlay: FarmOverlay) => {
  overlay.group.updateMatrixWorld(true)
  return overlay.group.children.filter((part): part is THREE.Mesh => part instanceof THREE.Mesh && !(part instanceof THREE.InstancedMesh) && part.visible)
}

const ground = (mesh: THREE.Mesh) => {
  const position = mesh.geometry.getAttribute('position')
  return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
}

const pot = (tile_x: number, tile_y: number, w: number, h: number): FarmPot => ({ ...demoFarm.pots[0], tile_x, tile_y, w, h })

test('hovering a one-tile pot rings it, round and centred on its tile', () => {
  const overlay = new FarmOverlay()
  overlay.hover(pot(3, 4, 1, 1))

  const [ring] = shown(overlay)
  const points = ground(ring)
  const reach = points.map(({ x, z }) => Math.hypot(x - 3.5, z - 4.5))
  expect(Math.min(...reach)).toBeCloseTo(0.5)
  expect(Math.max(...reach)).toBeCloseTo(0.57)
})

test.each([
  ['hovering', (overlay: FarmOverlay) => overlay.hover(pot(10, 2, 8, 4))],
  ['opening the sheet of', (overlay: FarmOverlay) => overlay.select({ x: 10, y: 2, w: 8, h: 4 })],
])('%s a 4x8 bed frames its footprint from just outside, so the bed hides none of it and none shows past its edges', (_, mark) => {
  const overlay = new FarmOverlay()
  mark(overlay)

  const [frame] = shown(overlay)
  const points = ground(frame)
  const outside = ({ x, z }: THREE.Vector3) => x <= 10 + 1e-6 || x >= 18 - 1e-6 || z <= 2 + 1e-6 || z >= 6 - 1e-6
  expect(points.every(outside)).toBe(true)
  const box = new THREE.Box3().setFromPoints(points)
  expect(box.min.x).toBeGreaterThan(9.85)
  expect(box.max.x).toBeLessThan(18.15)
  expect(box.min.z).toBeGreaterThan(1.85)
  expect(box.max.z).toBeLessThan(6.15)
})

test('a one-tile pot hovered after a bed is ringed again, and the bed frame is freed', () => {
  const overlay = new FarmOverlay()
  overlay.hover(pot(10, 2, 8, 4))
  const [frame] = shown(overlay)
  const framed = frame.geometry
  let freed = false
  framed.addEventListener('dispose', () => (freed = true))

  overlay.hover(pot(3, 4, 1, 1))

  const [ring] = shown(overlay)
  expect(ring.geometry).not.toBe(framed)
  expect(freed).toBe(true)
  expect(Math.max(...ground(ring).map(({ x, z }) => Math.hypot(x - 3.5, z - 4.5)))).toBeCloseTo(0.57)
})
