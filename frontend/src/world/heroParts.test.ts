import * as THREE from 'three'
import { expect, test } from 'vitest'
import { decodeParts, encodeParts, shellGeometry } from './heroParts'

const soup = () => {
  const g = new THREE.BoxGeometry(0.3, 0.5, 0.2).toNonIndexed()
  g.deleteAttribute('uv')
  return g
}

test('a mesh survives the round trip within quantisation error, indexed and shared', () => {
  const source = soup()
  const { manifest, buffer } = encodeParts({ box: source }, {}, { eyeZ: 0.25 })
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

test('a shell is stored as one radius per vertex and rebuilt the same', () => {
  const radii = Float32Array.from({ length: (12 + 1) * (Math.round(12 * 0.78) + 1) }, (_, i) => 0.2 + (i % 7) * 0.01)
  const { manifest, buffer } = encodeParts({}, { hair: { segments: 12, radii } }, {})
  expect(buffer.byteLength).toBeLessThanOrEqual(radii.length * 2 + 3)
  const rebuilt = decodeParts(manifest, buffer).geometries.get('hair')
  const reference = shellGeometry(12, radii)
  const a = rebuilt?.attributes.position.array ?? []
  const b = reference.attributes.position.array
  expect(a.length).toBe(b.length)
  for (let i = 0; i < b.length; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(1e-5)
})
