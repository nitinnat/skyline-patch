import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { assert, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { addAmbientLife, animatePlantIn, playLevelBurst, playWaterSplash, popMarker } from './life'
import { now, runMotion, spring } from './motion'
import { acquireVisitor } from './visitorModels'
import { type Body, VISITORS } from './visitors'

const after = (seconds: number) => runMotion(now() + seconds)

// Everything under `root` that a frame would draw.
const drawable = (root: THREE.Object3D) => {
  const found: THREE.Mesh[] = []
  root.traverseVisible((part) => {
    if (part instanceof THREE.Mesh) found.push(part)
  })
  return found
}

function visitorModels(found = true) {
  serveModels('models/visitors/')
  server.use(http.get('*/models/visitors/:file', ({ params }) =>
    found
      ? HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/visitors/${params.file}`)).buffer)
      : new HttpResponse(null, { status: 404 }),
  ))
}

async function modelsSettled() {
  const leases = VISITORS.map(({ key }) => acquireVisitor(key))
  await Promise.all(leases.map(({ ready }) => ready))
  for (const lease of leases) lease.release()
}

const BODIES = new Map(VISITORS.map(({ key, body }) => [key, body]))

function drawn(life: { object: THREE.Object3D }) {
  const count: Partial<Record<Body, number>> = {}
  for (const child of life.object.children) {
    const body = BODIES.get(child.name)
    if (body && child.visible) count[body] = (count[body] ?? 0) + 1
  }
  return count
}

test('a spring overshoots a little and settles at one', () => {
  expect(spring(0)).toBe(0)
  expect(Math.max(...Array.from({ length: 60 }, (_, i) => spring(i / 60)))).toBeGreaterThan(1)
  expect(spring(3)).toBeCloseTo(1, 3)
})

test('a plant pops in from small and ends at its own scale', () => {
  const plant = new THREE.Group()
  plant.scale.setScalar(1.5)
  animatePlantIn(plant)
  expect(plant.scale.x).toBeCloseTo(0.6)
  after(0.1)
  expect(plant.scale.x).toBeGreaterThan(0.6)
  after(1)
  expect(plant.scale.toArray()).toEqual([1.5, 1.5, 1.5])
})

test('a splash adds droplets for a moment and then cleans up', () => {
  const scene = new THREE.Scene()
  playWaterSplash(scene, new THREE.Vector3(1, 0.4, 2))
  expect(drawable(scene).some((part) => part instanceof THREE.InstancedMesh)).toBe(true)
  after(0.3)
  expect(drawable(scene).length).toBeGreaterThan(1)
  after(2)
  expect(scene.children).toEqual([])
})

test('a splash throws drops big and bright enough to read at the zoom of a laptop', () => {
  const scene = new THREE.Scene()
  playWaterSplash(scene, new THREE.Vector3(1, 0.4, 2))
  after(0.3)
  const drops = drawable(scene).find((part): part is THREE.InstancedMesh => part instanceof THREE.InstancedMesh)
  assert(drops, 'the splash has no drops')
  const shape = new THREE.Matrix4()
  drops.getMatrixAt(0, shape)
  const scale = new THREE.Vector3().setFromMatrixScale(shape)
  const material = drops.material
  expect(scale.x).toBeGreaterThan(0.09)
  expect(material instanceof THREE.MeshStandardMaterial && material.emissiveIntensity).toBeGreaterThan(0.5)
})

test('a popped marker sparkles, then leaves its parent', async () => {
  const pot = new THREE.Group()
  const marker = new THREE.Group()
  marker.scale.setScalar(1.4)
  pot.add(marker)
  const done = popMarker(marker)
  expect(drawable(pot)).toHaveLength(1)
  after(0.1)
  expect(marker.scale.x).toBeGreaterThan(1.4)
  after(1)
  await done
  expect(pot.children).toEqual([])
  expect(marker.scale.x).toBeCloseTo(1.4)
})

test('a level burst sparkles around the hero and then cleans up', () => {
  const hero = new THREE.Group()
  const body = new THREE.Group()
  hero.add(body)
  playLevelBurst(hero)
  expect(drawable(hero).length).toBeGreaterThan(0)
  after(0.5)
  expect(drawable(hero).length).toBeGreaterThan(0)
  after(2)
  expect(hero.children).toEqual([body])
})

test('wildlife draws its creatures on the motion runner and leaves nothing behind when disposed', async () => {
  visitorModels()
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [] },
  })
  await modelsSettled()
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  expect(drawn(life)).toEqual({ butterfly: 4, bee: 3, bird: 2 })
  expect(after(0)).toBe(true)
  life.dispose()
  expect(after(0)).toBe(false)
  expect(scene.children).toEqual([])
})

test.each([
  ['is still loading', true],
  ['failed to load', false],
])('a visitor whose model %s is on the farm but shows nothing', async (_why, found) => {
  visitorModels(found)
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [] },
  })
  if (!found) await modelsSettled()
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  const meshes: THREE.Object3D[] = []
  life.object.traverseVisible((part) => {
    if (part instanceof THREE.Mesh) meshes.push(part)
  })

  expect(life.creatures.filter(({ shown }) => shown > 0)).toHaveLength(9)
  expect(meshes).toEqual([])
  await modelsSettled()
  life.dispose()
})

test('on a day too cold for insects only the birds come out', async () => {
  visitorModels()
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [] },
  })
  life.feel(41)
  await modelsSettled()
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  expect(drawn(life)).toEqual({ bird: 2 })
  life.dispose()
})

test('wildlife tells who is about that the guide does not hold yet, only when that changes', () => {
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const about = vi.fn()
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [] },
    about,
  })
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  expect(about.mock.calls).toEqual([[[]]])
  life.know([])
  for (let t = 3.1; t < 4; t += 0.1) after(t)
  expect(about).toHaveBeenCalledTimes(2)
  const keys: string[] = about.mock.calls[1][0]
  expect(keys.length).toBeGreaterThan(0)
  life.know(keys)
  for (let t = 4.1; t < 5; t += 0.1) after(t)
  expect(about).toHaveBeenLastCalledWith([])
  life.dispose()
})
