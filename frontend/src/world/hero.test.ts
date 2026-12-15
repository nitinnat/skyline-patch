import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { buildHero } from './hero'
import { encodeParts } from './heroParts'

beforeEach(() => {
  serveModels('models/hero/')
  server.use(http.get('*/models/hero/hero.glb', () => new HttpResponse(null, { status: 404 })))
})

const NAMES = ['face', 'hair', 'beard', 'brows', 'pelvis', 'arm', 'leg-0', 'leg--1', 'leg-1']
NAMES.push('sneaker', 'sole', 'foot', 'sandal', 'boot', 'over-gardening')
for (const outfit of ['everyday', 'weekend', 'gardening']) NAMES.push(`torso-${outfit}`, `sleeve-${outfit}`)

function bakedParts() {
  const parts = Object.fromEntries(NAMES.map((name) => [name, new THREE.TetrahedronGeometry(0.1)]))
  return encodeParts(parts, { eyeZ: 0.25, mouthZ: 0.22 })
}

test('without his sculpted file the hero is assembled from the baked parts, with the beard as an option', async () => {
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
  expect(second.object).not.toBe(hero.object)
})

test('waving and walking move the joints away from the idle pose', async () => {
  const { manifest, buffer } = bakedParts()
  server.use(
    http.get('*/models/hero/hero.json', () => HttpResponse.json(manifest)),
    http.get('*/models/hero/hero.bin', () => HttpResponse.arrayBuffer(buffer)),
  )
  const pose = (object: THREE.Object3D) => {
    const angles: number[] = []
    object.traverse((part) => angles.push(part.rotation.x, part.rotation.z))
    return angles
  }
  const [idle, waving, walking] = await Promise.all(
    [0, 1, 2].map(() => buildHero({ outfit: 'gardening', beard: true })),
  )
  waving.play('wave')
  walking.play('walk')
  for (const hero of [idle, waving, walking]) for (let k = 0; k < 10; k++) hero.update(0.05)

  expect(pose(waving.object)).not.toEqual(pose(idle.object))
  expect(pose(walking.object)).not.toEqual(pose(idle.object))
  expect(pose(walking.object)).not.toEqual(pose(waving.object))
})
