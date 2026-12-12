import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import type { FarmPlant, PotSize, Stage } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { potFiles } from '../test/pots'
import { plantModelFile, plantModelReady } from '../world/plantModels'
import { only } from '../world/season'
import { potModel } from './farmLand'
import { planFarm } from './farmPlan'
import { loadPotModels } from './potModels'

const winter = { season: 'winter' as const, progress: 0.5, mix: only('winter') }

beforeEach(() => {
  serveModels()
  server.use(
    http.get(/\/models\/plants\/.+\.glb$/, ({ request }) => {
      const path = new URL(request.url).pathname.split('/models/plants/')[1]
      return HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/plants/${path}`)).buffer)
    }),
    potFiles(),
  )
})

type Planting = [key: string, size: PotSize, x: number, y: number, sheltered?: boolean, stage?: Stage]

async function balcony(plantings: Planting[]) {
  await loadPotModels()
  const [planned] = planFarm(demoFarm).pots
  const scene = new THREE.Scene()
  const pots = await Promise.all(
    plantings.map(async ([key, size, x, y, sheltered = true, stage = 'blooming'], i) => {
      const plant: FarmPlant = { ...planned.pot.plants[0], id: i + 1, catalogue_key: key, model: null, stage }
      await plantModelReady(plant, stage, 'leaf')
      const pot = { ...planned.pot, id: i + 1, w: 1, h: 1, tile_x: x, tile_y: y, size, sheltered, plants: [plant] }
      const model = potModel({ ...planned, pot, x: x + 0.5, z: y + 0.5, mark: null }, winter)
      model.position.set(x + 0.5, 0.05, y + 0.5)
      model.userData.file = plantModelFile(plant, stage, 'leaf')
      model.userData.ground = new THREE.Box3(new THREE.Vector3(x, -Infinity, y), new THREE.Vector3(x + 1, Infinity, y + 1))
      return model
    }),
  )
  scene.add(...pots)
  scene.updateMatrixWorld(true)
  return pots
}

const coverOf = (pot: THREE.Object3D) => pot.getObjectByName('cloche')
const coversOf = (pots: THREE.Object3D[]) => pots.flatMap((pot) => coverOf(pot) ?? [])
const boxOf = (object: THREE.Object3D) => new THREE.Box3().setFromObject(object)
const isGlass = (cover: THREE.Object3D) => {
  let glass = false
  cover.traverse((part) => (glass ||= part instanceof THREE.Mesh && part.material instanceof THREE.MeshPhysicalMaterial))
  return glass
}

function pointsOf(root: THREE.Object3D) {
  const points: THREE.Vector3[] = []
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return
    const position = mesh.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld))
  })
  return points
}

// Every point of every plant has glass above it, under the bell's dome. The ray leans a hair off upright, so a point on
// the bell's axis is not seen through the pinhole at its crown.
function uncovered(pots: THREE.Object3D[]) {
  const glass: THREE.Mesh[] = []
  for (const cover of coversOf(pots)) cover.traverse((part) => part instanceof THREE.Mesh && part.material instanceof THREE.MeshPhysicalMaterial && glass.push(part))
  const ray = new THREE.Raycaster()
  const up = new THREE.Vector3(0.01, 1, 0.013).normalize()
  const points = pots.flatMap((pot) => pot.children.filter(({ name }) => name.startsWith('plant-')).flatMap(pointsOf))
  const under = (point: THREE.Vector3) => {
    ray.set(point, up)
    return ray.intersectObjects(glass, false).length > 0
  }
  return { out: points.filter((point) => !under(point)).length, all: points.length }
}

// Every point of every plant under fleece has cloth round it: looking out level from the pot's axis through the point
// meets the fleece, or the point sits below the fleece in the pot.
function poking(pots: THREE.Object3D[]) {
  const ray = new THREE.Raycaster()
  return pots.flatMap((pot) => {
    const fleece = pot.getObjectByName('fleece')!
    const below = boxOf(fleece).min.y
    const vessel = boxOf(pot.getObjectByName('vessel')!)
    const axis = new THREE.Vector3().setFromMatrixPosition(pot.matrixWorld)
    const points = pot.children.filter(({ name }) => name.startsWith('plant-')).flatMap(pointsOf)
    return points.filter((point) => {
      if (point.y < below) return !vessel.containsPoint(point)
      const out = new THREE.Vector3(point.x - axis.x, 0, point.z - axis.z)
      ray.set(point, out.lengthSq() > 1e-8 ? out.normalize() : new THREE.Vector3(1, 0, 0))
      return ray.intersectObject(fleece, false).length === 0
    })
  })
}

test('four sheltered peppers, brinjal and okra in a row each stand under fleece inside their own tile, none touching the next', async () => {
  const pots = await balcony([
    ['baby-brinjal', 'M', 0, 0],
    ['okra', 'M', 0, 1],
    ['chilli', 'L', 0, 2],
    ['banana-pepper', 'M', 0, 3],
  ])
  const covers = coversOf(pots)

  expect(covers).toHaveLength(4)
  expect(covers.some(isGlass)).toBe(false)
  pots.forEach((pot) => expect(pot.userData.ground.containsBox(boxOf(coverOf(pot)!))).toBe(true))
  covers.forEach((a, i) => covers.slice(i + 1).forEach((b) => expect(boxOf(a).intersectsBox(boxOf(b))).toBe(false)))
})

test.each<Planting>([
  ['baby-brinjal', 'M', 0, 0],
  ['brinjal', 'M', 0, 0],
  ['okra', 'M', 0, 0],
  ['chilli', 'L', 0, 0],
  ['banana-pepper', 'M', 0, 0],
  ['chilli', 'S', 0, 0],
  ['grape-tomato', 'L', 0, 0],
  ['yellow-pear-tomato', 'M', 0, 0],
])('fleece over a sheltered fruiting %s in a %s pot draws the plant in, so no leaf, fruit or pod pokes out of it', async (key, size, x, y) => {
  const [pot] = await balcony([[key, size, x, y]])
  const [open] = await balcony([[key, size, x, y, false]])
  const spread = (model: THREE.Object3D) => boxOf(model.getObjectByName(`plant-${key}`)!)

  expect(pot.getObjectByName('fleece')).toBeDefined()
  expect(pot.userData.file).toMatch(/blooming-fruit\.glb$/)
  expect(poking([pot])).toEqual([])
  expect(spread(pot).max.y).toBeCloseTo(spread(open).max.y, 5)
})

test.each<[string, Planting[]]>([
  ['with an open pot in the gap between them', [['banana-pepper', 'M', 0, 0], ['okra', 'M', 1, 0, false], ['chilli', 'M', 2, 0]]],
  ['three in an L with the open fourth corner', [['baby-brinjal', 'M', 0, 0], ['chilli', 'M', 1, 0], ['okra', 'M', 0, 1], ['banana-pepper', 'M', 1, 1, false]]],
  ['corner to corner, with an open pot beside both', [['chilli', 'L', 0, 0], ['baby-brinjal', 'M', 1, 1], ['okra', 'S', 0, 1, false]]],
  ['first and third of a row of four', [['banana-pepper', 'M', 0, 0], ['okra', 'M', 1, 0, false], ['chilli', 'M', 2, 0], ['baby-brinjal', 'M', 3, 0, false]]],
])('sheltered pots %s never cover an open pot or its plant', async (_, plantings) => {
  const pots = await balcony(plantings)
  const open = pots.filter((_, i) => plantings[i][4] === false)
  const covers = coversOf(pots).map(boxOf)
  const exposed = open.flatMap((pot) => [
    ...pointsOf(pot.getObjectByName('vessel')!),
    ...pot.children.filter(({ name }) => name.startsWith('plant-')).flatMap(pointsOf).filter((point) => pot.userData.ground.containsPoint(point)),
  ])

  expect(covers).toHaveLength(pots.length - open.length)
  open.forEach((pot) => expect(coverOf(pot)).toBeUndefined())
  expect(exposed.length).toBeGreaterThan(1000)
  expect(exposed.filter((point) => covers.some((cover) => cover.containsPoint(point)))).toEqual([])
  pots.forEach((pot) => coverOf(pot) && expect(pot.userData.ground.containsBox(boxOf(coverOf(pot)!))).toBe(true))
})

test.each<Planting>([
  ['basil', 'M', 0, 0, true, 'growing'],
  ['coriander', 'S', 0, 0, true, 'blooming'],
  ['mint', 'L', 0, 0, true, 'growing'],
  ['beetroot', 'M', 0, 0, true, 'growing'],
])('a sheltered %s in a %s pot that fits under glass gets a bell inside its tile with every leaf under it', async (...planting) => {
  const [pot] = await balcony([planting])
  const cover = coverOf(pot)!
  const { out, all } = uncovered([pot])

  expect(isGlass(cover)).toBe(true)
  expect(pot.userData.ground.containsBox(boxOf(cover))).toBe(true)
  expect(all).toBeGreaterThan(100)
  expect(out).toBe(0)
})

test('a sheltered garden pea in pod gets a bell inside its tile with every pod and leaf under it', async () => {
  const [pot] = await balcony([['garden-pea', 'M', 0, 0]])
  const { out, all } = uncovered([pot])

  expect(pot.userData.file).toMatch(/blooming-fruit\.glb$/)
  expect(isGlass(coverOf(pot)!)).toBe(true)
  expect(all).toBeGreaterThan(100)
  expect(out).toBe(0)
})

test('fleece is tied round the pot it covers', async () => {
  const [pot] = await balcony([['banana-pepper', 'S', 0, 0]])
  const vessel = boxOf(pot.getObjectByName('vessel')!)
  const fleece = boxOf(coverOf(pot)!)

  expect(fleece.min.y).toBeGreaterThan(vessel.min.y + (vessel.max.y - vessel.min.y) / 2)
  expect(fleece.min.y).toBeLessThan(vessel.max.y)
  expect(fleece.max.y).toBeGreaterThan(boxOf(pot.getObjectByName('plant-banana-pepper')!).max.y)
})
