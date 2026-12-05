import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { expect, test } from 'vitest'
import { server } from '../test/handlers'
import { buildHero } from './hero'
import { encodeParts } from './heroParts'

const NAMES = ['face', 'brows', 'pelvis', 'arm', 'leg-0', 'leg--1', 'leg-1', 'sneaker', 'sole', 'foot', 'sandal', 'boot', 'over-gardening']
for (const outfit of ['everyday', 'weekend', 'gardening']) NAMES.push(`torso-${outfit}`, `sleeve-${outfit}`)

function bakedParts() {
  const parts = Object.fromEntries(NAMES.map((name) => [name, new THREE.TetrahedronGeometry(0.1)]))
  const radii = new Float32Array((8 + 1) * (Math.round(8 * 0.78) + 1)).fill(0.25)
  return encodeParts(parts, { hair: { segments: 8, radii }, beard: { segments: 8, radii } }, { eyeZ: 0.25, mouthZ: 0.22 })
}

test('the hero is assembled from the baked parts, with the beard as an option', async () => {
  const { manifest, buffer } = bakedParts()
  let fetched = 0
  server.use(
    http.get('*/models/hero/hero.json', () => {
      fetched += 1
      return HttpResponse.json(manifest)
    }),
    http.get('*/models/hero/hero.bin', () => HttpResponse.arrayBuffer(buffer)),
  )
  const hero = await buildHero({ outfit: 'gardening', beard: false })
  const meshes: THREE.Mesh[] = []
  hero.object.traverse((o) => o instanceof THREE.Mesh && meshes.push(o))
  expect(meshes.length).toBeGreaterThan(20)
  expect(meshes.filter((m) => m.visible).length).toBe(meshes.length - 1)

  const second = await buildHero({ outfit: 'everyday', beard: true })
  expect(fetched).toBe(1)
  hero.play('wave')
  hero.update(0.5)
  second.play('walk')
  second.update(0.5)
})
