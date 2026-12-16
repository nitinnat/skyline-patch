import * as THREE from 'three'
import { expect, test } from 'vitest'
import { pose } from './stressPose'

const stem = () => {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.2, 0.5, 0, 0.3, 1, 0], 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([0.2, 0.6, 0.2, 0.2, 0.6, 0.2, 0.9, 0.2, 0.2], 3))
  return geometry
}
const at = (geometry: THREE.BufferGeometry, name: string, i: number) => new THREE.Vector3().fromBufferAttribute(geometry.getAttribute(name), i)

test('a drooped plant keeps its base where it stands, sinks its top and leans it out', () => {
  const geometry = stem()

  pose([geometry], 'drooped')

  expect(at(geometry, 'position', 0)).toEqual(new THREE.Vector3(0, 0, 0))
  expect(at(geometry, 'position', 2).y).toBeLessThan(0.8)
  expect(at(geometry, 'position', 2).x).toBeGreaterThan(0.3)
  expect(geometry.boundingBox?.max.y).toBeLessThan(1)
})

test('a frosted plant keeps its shape but its colours go dull and grey', () => {
  const geometry = stem()
  const green = new THREE.Color(0.2, 0.6, 0.2)

  pose([geometry], 'frosted')

  const leaf = new THREE.Color().fromBufferAttribute(geometry.getAttribute('color'), 0)
  expect(geometry.getAttribute('position').array).toEqual(stem().getAttribute('position').array)
  expect(leaf.getHSL({ h: 0, s: 0, l: 0 }).s).toBeLessThan(green.getHSL({ h: 0, s: 0, l: 0 }).s / 2)
})
