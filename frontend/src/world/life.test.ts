import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { assert, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { addAmbientLife, animatePlantIn, easeSpread, playLevelBurst, playWaterSplash, popMarker } from './life'
import { now, runMotion, spring } from './motion'
import { buildMarker, sizeMarker } from './pots'
import { visitorAsset } from './visitorModels'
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

const modelsSettled = () => Promise.all(VISITORS.map(({ key }) => visitorAsset(key)))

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

test('a plant let out from under fleece eases back to its full spread and its place in the pot', () => {
  const pot = (spread: number) => {
    const plant = Object.assign(new THREE.Group(), { name: 'plant-chilli', userData: { plantId: 7 } })
    plant.scale.set(spread, 1, spread)
    plant.position.set(0.2 * spread, 0.1, 0)
    return new THREE.Group().add(plant)
  }
  const redrawn = pot(1)
  const plant = redrawn.getObjectByName('plant-chilli')!

  easeSpread(pot(0.6), redrawn)
  expect(plant.scale.x).toBeCloseTo(0.6)
  expect(plant.position.x).toBeCloseTo(0.12)
  after(0.2)
  expect(plant.scale.x).toBeGreaterThan(0.6)
  expect(plant.scale.x).toBeLessThan(1)
  after(1)
  expect(plant.scale.toArray()).toEqual([1, 1, 1])
  expect(plant.position.toArray()).toEqual([0.2, 0.1, 0])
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

test('a popped marker sparkles round itself, as far as its size, then leaves its parent', async () => {
  const pot = new THREE.Group()
  const marker = buildMarker('water', new THREE.Box3(new THREE.Vector3(-0.1, 0, -0.1), new THREE.Vector3(0.1, 0.2, 0.1)))
  sizeMarker(marker, 1)
  marker.scale.setScalar(1.4)
  pot.add(marker)
  pot.updateMatrixWorld(true)
  const shown = new THREE.Box3().setFromObject(marker)
  const done = popMarker(marker)
  const sparks = pot.children.find((part) => part instanceof THREE.InstancedMesh)
  assert(sparks instanceof THREE.InstancedMesh)
  after(0.1)
  expect(marker.scale.x).toBeGreaterThan(1.4)
  after(0.3)
  sparks.computeBoundingBox()
  pot.updateMatrixWorld(true)
  const burst = sparks.boundingBox?.clone().applyMatrix4(sparks.matrixWorld)
  assert(burst)
  const middle = burst.getCenter(new THREE.Vector3()).y
  expect(middle).toBeGreaterThan(shown.min.y)
  expect(middle).toBeLessThan(shown.max.y)
  expect(burst.max.x - burst.min.x).toBeLessThan(5 * (shown.max.x - shown.min.x))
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

// The page keeps every model it loads, so these run before any test loads them, the failure first.
test.each([
  ['failed to load', false],
  ['is still loading', true],
])('a visitor whose model %s is on the farm but shows nothing', async (_why, found) => {
  visitorModels(found)
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [], hosts: new Map(), nests: [], hotels: [], logs: [], feeders: [], banks: [] },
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

test('wildlife draws its creatures on the motion runner and leaves nothing behind when disposed', async () => {
  visitorModels()
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [], hosts: new Map(), nests: [], hotels: [], logs: [], feeders: [], banks: [] },
  })
  await modelsSettled()
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  expect(drawn(life)).toEqual({ butterfly: 4, bee: 3, bird: 2 })
  expect(after(0)).toBe(true)
  life.dispose()
  expect(after(0)).toBe(false)
  expect(scene.children).toEqual([])
})

test('on a day too cold for insects only the birds come out', async () => {
  visitorModels()
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [], hosts: new Map(), nests: [], hotels: [], logs: [], feeders: [], banks: [] },
  })
  life.feel(41)
  await modelsSettled()
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  expect(drawn(life)).toEqual({ bird: 2 })
  life.dispose()
})

test('every visitor out near the gardener is told once, whether or not the guide holds it', () => {
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i * 0.2, y: 0, z: 0 }))
  const near = vi.fn()
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [], hosts: new Map(), nests: [], hotels: [], logs: [], feeders: [], banks: [] },
    hero: { x: 0.5, y: 0, z: 0 },
    near,
  })
  life.know(VISITORS.map(({ key }) => key))
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  for (let t = 3.1; t < 4; t += 0.1) after(t)
  expect(near.mock.calls.length).toBeGreaterThan(0)
  expect(near.mock.calls.length).toBeLessThanOrEqual(life.creatures.filter(({ shown }) => shown > 0).length)
  life.dispose()
})

test('wildlife tells who is about that the guide does not hold yet, only when that changes', () => {
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const about = vi.fn()
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [], hosts: new Map(), nests: [], hotels: [], logs: [], feeders: [], banks: [] },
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
