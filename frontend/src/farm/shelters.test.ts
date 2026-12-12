import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import type { FarmPlant, PotSize } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { potFiles } from '../test/pots'
import { plantModelReady } from '../world/plantModels'
import { only } from '../world/season'
import { potModel, shareCovers } from './farmLand'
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

type Planting = [key: string, size: PotSize, x: number, y: number, sheltered?: boolean]

async function balcony(plantings: Planting[]) {
  await loadPotModels()
  const [planned] = planFarm(demoFarm).pots
  const scene = new THREE.Scene()
  const pots = await Promise.all(
    plantings.map(async ([key, size, x, y, sheltered = true], i) => {
      const plant: FarmPlant = { ...planned.pot.plants[0], id: i + 1, catalogue_key: key, model: null, stage: 'blooming' }
      await plantModelReady(plant, 'blooming', 'leaf')
      const pot = { ...planned.pot, id: i + 1, w: 1, h: 1, tile_x: x, tile_y: y, size, sheltered, plants: [plant] }
      const model = potModel({ ...planned, pot, x: x + 0.5, z: y + 0.5, mark: null }, winter)
      model.position.set(x + 0.5, 0.05, y + 0.5)
      return model
    }),
  )
  shareCovers(pots)
  scene.add(...pots)
  scene.updateMatrixWorld(true)
  return pots
}

const coverOf = (pot: THREE.Object3D) => pot.getObjectByName('cloche')
const coversOf = (pots: THREE.Object3D[]) => pots.flatMap((pot) => coverOf(pot) ?? [])
const plantsOf = (pot: THREE.Object3D) => pot.children.filter(({ name }) => name.startsWith('plant-'))
const glassOf = (covers: THREE.Object3D[]) => {
  const panes: THREE.Mesh[] = []
  for (const cover of covers) cover.traverse((part) => part instanceof THREE.Mesh && part.material instanceof THREE.MeshPhysicalMaterial && panes.push(part))
  return panes
}

function crossings(pots: THREE.Object3D[]) {
  const footprints = coversOf(pots).map((cover) => new THREE.Box3().setFromObject(cover))
  return footprints.flatMap((a, i) =>
    footprints.slice(i + 1).flatMap((b, k) => {
      const across = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x)
      const deep = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z)
      return across > 1e-4 && deep > 1e-4 ? [`covers ${i} and ${i + k + 1} share ${(across * deep).toFixed(3)} square tiles`] : []
    }),
  )
}

// Every point of every plant has glass straight above it, under a bell's dome or a frame's roof.
function uncovered(pots: THREE.Object3D[]) {
  const glass = glassOf(coversOf(pots))
  const ray = new THREE.Raycaster()
  const point = new THREE.Vector3()
  let out = 0
  let all = 0
  for (const plant of pots.flatMap(plantsOf))
    plant.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return
      const position = mesh.geometry.getAttribute('position')
      for (let i = 0; i < position.count; i++) {
        ray.set(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld), new THREE.Vector3(0, 1, 0))
        all++
        if (!ray.intersectObjects(glass, false).length) out++
      }
    })
  return { out, all }
}

test('four sheltered pots of peppers, brinjal and okra in a row share one cold frame, a section each, none cutting into the next', async () => {
  const pots = await balcony([
    ['baby-brinjal', 'M', 0, 0],
    ['okra', 'M', 0, 1],
    ['chilli', 'L', 0, 2],
    ['banana-pepper', 'M', 0, 3],
  ])
  const covers = coversOf(pots)

  expect(covers).toHaveLength(4)
  expect(glassOf(covers).some(({ geometry }) => geometry instanceof THREE.LatheGeometry)).toBe(false)
  expect(new Set(covers.map((cover) => new THREE.Box3().setFromObject(cover).max.y.toFixed(3))).size).toBe(1)
  expect(crossings(pots)).toEqual([])
  const { out, all } = uncovered(pots)
  expect(all).toBeGreaterThan(1000)
  expect(out).toBe(0)
})

test('a block of sheltered pots two by two shares one frame that keeps every leaf under glass', async () => {
  const pots = await balcony([
    ['baby-brinjal', 'M', 4, 4],
    ['okra', 'S', 5, 4],
    ['chilli', 'M', 4, 5],
    ['banana-pepper', 'L', 5, 5],
  ])

  expect(coversOf(pots)).toHaveLength(4)
  expect(crossings(pots)).toEqual([])
  expect(uncovered(pots).out).toBe(0)
})

test('a sheltered pot with free tiles around it keeps a bell of its own that holds the whole plant', async () => {
  const pots = await balcony([
    ['banana-pepper', 'M', 0, 0],
    ['okra', 'M', 6, 0, false],
  ])
  const covers = coversOf(pots)

  expect(covers).toHaveLength(1)
  expect(glassOf(covers).some(({ geometry }) => geometry instanceof THREE.LatheGeometry)).toBe(true)
  expect(uncovered([pots[0]]).out).toBe(0)
  expect(coverOf(pots[1])).toBeUndefined()
})

test('sheltered pots a free tile apart, or corner to corner, never cover the same ground', async () => {
  const pots = await balcony([
    ['banana-pepper', 'M', 0, 0],
    ['chilli', 'M', 2, 0],
    ['baby-brinjal', 'L', 3, 1],
    ['okra', 'S', 9, 9],
  ])

  expect(coversOf(pots)).toHaveLength(4)
  expect(crossings(pots)).toEqual([])
  expect(uncovered(pots).out).toBe(0)
})
