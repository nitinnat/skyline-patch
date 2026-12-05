import * as THREE from 'three'
import { expect, test } from 'vitest'
import { decodeParts, encodeParts } from './heroParts'

const soup = () => {
  const g = new THREE.BoxGeometry(0.3, 0.5, 0.2).toNonIndexed()
  g.deleteAttribute('uv')
  return g
}

test('a mesh survives the round trip within quantisation error, indexed and shared', () => {
  const source = soup()
  const { manifest, buffer } = encodeParts({ box: source }, { eyeZ: 0.25 })
  const { geometries, anchors } = decodeParts(manifest, buffer)
  const box = geometries.get('box')
  expect(anchors).toEqual({ eyeZ: 0.25 })
  expect(box?.index?.count).toBe(source.attributes.position.count)
  expect(box?.attributes.position.count).toBeLessThan(source.attributes.position.count)
  const expected = new THREE.Box3().setFromObject(new THREE.Mesh(source))
  const actual = new THREE.Box3().setFromObject(new THREE.Mesh(box))
  expect(actual.min.distanceTo(expected.min)).toBeLessThan(1e-4)
  expect(actual.max.distanceTo(expected.max)).toBeLessThan(1e-4)
})
