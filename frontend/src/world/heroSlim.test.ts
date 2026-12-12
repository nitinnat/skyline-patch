import * as THREE from 'three'
import { assert, expect, test } from 'vitest'
import { slim } from './heroSlim'

const triangles = (g: THREE.BufferGeometry) => (g.index?.count ?? g.attributes.position.count) / 3

test('a dense smooth surface keeps its shape and shading on a fraction of the triangles', async () => {
  const source = new THREE.SphereGeometry(0.25, 160, 120).toNonIndexed()
  source.deleteAttribute('uv')
  const slimmed = await slim(source, 2e-4)

  expect(triangles(slimmed)).toBeLessThan(triangles(source) / 3)
  const pos = slimmed.attributes.position
  const nor = slimmed.attributes.normal
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  assert(slimmed.index, 'the slimmed surface has no faces')
  const index = slimmed.index.array
  expect(index.length).toBeGreaterThan(300)
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(pos, index[i])
    b.fromBufferAttribute(pos, index[i + 1])
    c.fromBufferAttribute(pos, index[i + 2])
    expect(0.25 - a.add(b).add(c).divideScalar(3).length()).toBeLessThan(5e-4)
  }
  for (let i = 0; i < pos.count; i++) expect(a.fromBufferAttribute(nor, i).dot(b.fromBufferAttribute(pos, i).normalize())).toBeGreaterThan(0.9999)
})

test('a crease is kept where the normals split', async () => {
  const source = new THREE.BoxGeometry(0.3, 0.5, 0.2, 24, 40, 16)
  source.deleteAttribute('uv')
  const slimmed = await slim(source, 2e-4)

  expect(triangles(slimmed)).toBe(12)
  slimmed.computeBoundingBox()
  source.computeBoundingBox()
  expect(slimmed.boundingBox).toEqual(source.boundingBox)
})
