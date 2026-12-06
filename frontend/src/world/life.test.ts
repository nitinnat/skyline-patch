import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { addAmbientLife, animatePlantIn, playLevelBurst, playWaterSplash, popMarker } from './life'
import { now, runMotion, spring } from './motion'

const after = (seconds: number) => runMotion(now() + seconds)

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
  expect(scene.children.length).toBe(3)
  after(0.3)
  expect(scene.children.length).toBe(3)
  after(2)
  expect(scene.children.length).toBe(0)
})

test('a splash throws drops big and bright enough to read at the zoom of a laptop', () => {
  const scene = new THREE.Scene()
  playWaterSplash(scene, new THREE.Vector3(1, 0.4, 2))
  after(0.3)
  const drops = scene.children.find((child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh)
  const shape = new THREE.Matrix4()
  drops?.getMatrixAt(0, shape)
  const scale = new THREE.Vector3().setFromMatrixScale(shape)
  const material = drops?.material
  expect(scale.x).toBeGreaterThan(0.09)
  expect(material instanceof THREE.MeshStandardMaterial && material.emissiveIntensity).toBeGreaterThan(0.5)
})

test('a popped marker sparkles, then leaves its parent', async () => {
  const pot = new THREE.Group()
  const marker = new THREE.Group()
  marker.scale.setScalar(1.4)
  pot.add(marker)
  const done = popMarker(marker)
  expect(pot.children.length).toBe(2)
  after(0.1)
  expect(marker.scale.x).toBeGreaterThan(1.4)
  after(1)
  await done
  expect(pot.children).toEqual([])
  expect(marker.scale.x).toBeCloseTo(1.4)
})

test('a level burst sparkles around the hero and then cleans up', () => {
  const hero = new THREE.Group()
  hero.add(new THREE.Group())
  playLevelBurst(hero)
  expect(hero.children.length).toBe(2)
  after(0.5)
  expect(hero.children.length).toBe(2)
  after(2)
  expect(hero.children.length).toBe(1)
})

test('wildlife draws its creatures on the motion runner and leaves nothing behind when disposed', () => {
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [] },
  })
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  const drawn = life.object.children.flatMap((child) => (child instanceof THREE.InstancedMesh && child.visible ? [child.count] : []))
  expect(drawn).toEqual([4, 3, 2])
  expect(after(0)).toBe(true)
  life.dispose()
  expect(after(0)).toBe(false)
  expect(scene.children).toEqual([])
})

test('on a day too cold for insects only the birds come out', () => {
  const scene = new THREE.Scene()
  const spots = Array.from({ length: 6 }, (_, i) => ({ x: i, y: 0, z: 0 }))
  const life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 3, 6)), {
    habitat: { flowers: spots, blooms: spots, ground: spots, shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [] },
  })
  life.feel(41)
  for (let t = 0.1; t < 3; t += 0.1) after(t)
  const drawn = life.object.children.flatMap((child) => (child instanceof THREE.InstancedMesh && child.visible ? [child.count] : []))
  expect(drawn).toEqual([2])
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
