import * as THREE from 'three'
import { expect, test } from 'vitest'
import { screenRect } from './areaView'
import { hitTarget } from './sceneModel'

function camera(distance: number) {
  const out = new THREE.PerspectiveCamera(90, 1, 0.1, 100)
  out.position.set(0, 0, distance)
  out.lookAt(0, 0, 0)
  out.updateMatrixWorld()
  return out
}

test('a box is measured where it lands on screen', () => {
  const box = new THREE.Box3(new THREE.Vector3(-1, -1, 0), new THREE.Vector3(1, 1, 0))
  const rect = screenRect(box, camera(2), 400, 400)
  expect(rect.left).toBeCloseTo(100)
  expect(rect.right).toBeCloseTo(300)
  expect(rect.top).toBeCloseTo(100)
  expect(rect.bottom).toBeCloseTo(300)
})

test('a pot far away is drawn small but its target stays 48 pixels', () => {
  const pot = new THREE.Box3(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 0.9, 0.3))
  const rect = screenRect(pot, camera(40), 390, 300)
  expect(rect.right - rect.left).toBeLessThan(10)
  const target = hitTarget(rect)
  expect(target.width).toBe(48)
  expect(target.height).toBe(48)
  expect(target.left + 24).toBeCloseTo((rect.left + rect.right) / 2)
})

test('zooming in grows the target with the pot', () => {
  const pot = new THREE.Box3(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 0.9, 0.3))
  const near = camera(40)
  near.zoom = 30
  near.updateProjectionMatrix()
  const target = hitTarget(screenRect(pot, near, 390, 300))
  expect(target.width).toBeGreaterThan(48)
  expect(target.height).toBeGreaterThan(target.width)
})
