import * as THREE from 'three'
import { expect, test } from 'vitest'
import { screenRect } from './areaView'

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
