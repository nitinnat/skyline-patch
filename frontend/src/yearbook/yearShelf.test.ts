import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { loadRoomModels } from '../interior/roomModels'
import { createFinishes } from '../interior/shell'
import { furnitureFiles } from '../test/furniture'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { finishedYears, SHELF_HOLDS, SHELF_X, YearShelf } from './yearShelf'

const finishes = createFinishes()
const meshes = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part))
  return found
}

beforeEach(async () => {
  serveModels('models/furniture/')
  server.use(furnitureFiles())
  await loadRoomModels()
})

test('only finished years have a volume, oldest first, and no more than the shelf holds', () => {
  expect(finishedYears([2026], 2026)).toEqual([])
  expect(finishedYears([2026, 2025, 2024], 2026)).toEqual([2024, 2025])
  const many = Array.from({ length: 20 }, (_, k) => 2025 - k)
  expect(finishedYears(many, 2026)).toEqual(many.slice(0, SHELF_HOLDS).reverse())
})

test('a full shelf of volumes stands on the board between its bookends, drawn in a few meshes, and a ray picks the year it meets', () => {
  const shelf = new YearShelf(finishes)
  const years = Array.from({ length: SHELF_HOLDS }, (_, k) => 2014 + k)
  shelf.set(years)
  const box = new THREE.Box3().setFromObject(shelf.group)

  expect(meshes(shelf.group).filter(({ parent }) => parent === shelf.group).length).toBeLessThanOrEqual(4)
  expect(box.min.x).toBeGreaterThan(SHELF_X - 0.45)
  expect(box.max.x).toBeLessThan(SHELF_X + 0.45)
  expect(box.min.y).toBeCloseTo(1.42, 2)
  expect(box.max.y).toBeLessThan(1.8)
  expect(box.max.z).toBeLessThan(0.26)
  const front = (x: number) => new THREE.Ray(new THREE.Vector3(x, 1.6, 3), new THREE.Vector3(0, 0, -1))
  expect(shelf.pick(front(SHELF_X - 0.41))).toBe(2014)
  expect(shelf.pick(front(SHELF_X - 0.41 + 0.072 * 3))).toBe(2017)
  expect(shelf.pick(front(SHELF_X + 0.6))).toBeNull()
  shelf.dispose()
  expect(shelf.group.children).toHaveLength(0)
})

test('each year is lettered on its own cell of one texture, and an empty shelf draws nothing', () => {
  const shelf = new YearShelf(finishes)
  shelf.set([2024, 2025])
  const lettered = meshes(shelf.group).find(({ material }) => material instanceof THREE.MeshStandardMaterial && material.map)
  const uv = lettered?.geometry.getAttribute('uv')
  const us = uv ? Array.from({ length: uv.count }, (_, i) => uv.getX(i)) : []

  expect(lettered).toBeDefined()
  expect(Math.min(...us)).toBe(0)
  expect(Math.max(...us)).toBe(1)
  expect(us.filter((u) => u === 0.5)).toHaveLength(4)
  shelf.set([])
  expect(shelf.group.children).toHaveLength(0)
  shelf.dispose()
})
