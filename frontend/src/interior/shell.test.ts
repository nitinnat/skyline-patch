import * as THREE from 'three'
import { expect, test } from 'vitest'
import { COTTAGE } from './cottage'
import { buildShell, createFinishes, WALL_TALL } from './shell'

const { seen } = buildShell(COTTAGE, createFinishes())
const topAt = (x: number, z: number) =>
  new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0)).intersectObject(seen)[0]?.point.y ?? 0

test('the arch between the rooms is cut to the top of the wall, so from above it shows as a gap', () => {
  expect(topAt(8, 1)).toBeGreaterThan(WALL_TALL)
  expect(topAt(8, 3)).toBeLessThan(0.1)
  expect(topAt(8, 5)).toBeGreaterThan(WALL_TALL)
})

test('the low front wall is open over the front door', () => {
  expect(topAt(3.5, 6.15)).toBeLessThan(0.1)
  expect(topAt(2.5, 6.15)).toBeGreaterThan(0.4)
})
