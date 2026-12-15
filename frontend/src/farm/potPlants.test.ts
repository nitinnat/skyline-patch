import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { assert, beforeEach, expect, test } from 'vitest'
import type { FarmPlant, Stage } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { sizeMarker } from '../world/pots'
import { plantModelReady } from '../world/plantModels'
import { displayFeet } from '../world/plants/stage'
import { only } from '../world/season'
import type { PlantForm } from '../world/types'
import { potModel } from './farmLand'
import { planFarm } from './farmPlan'
import { eyeFor, FOV, nearestFor } from './follow'

const winter = { season: 'winter' as const, progress: 0.5, mix: only('winter') }
const BALCONY = ['banana-pepper', 'chilli', 'capsicum', 'okra', 'baby-brinjal']

beforeEach(() => {
  serveModels('models/plants/')
  server.use(
    http.get(/\/models\/plants\/.+\.glb$/, ({ request }) => {
      const path = new URL(request.url).pathname.split('/models/plants/')[1]
      return HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/plants/${path}`)).buffer)
    }),
  )
})

async function potOf(
  key: string,
  pot: { w: number; h: number; sheltered: boolean; water: boolean },
  { stage = 'growing', form = 'low_fruiting_bush' }: { stage?: Stage; form?: PlantForm } = {},
) {
  const [planned] = planFarm(demoFarm).pots
  const plant: FarmPlant = { ...planned.pot.plants[0], catalogue_key: key, model: null, form, stage }
  await plantModelReady(plant, stage, 'leaf')
  return potModel({ ...planned, pot: { ...planned.pot, ...pot, size: 'L', plants: [plant] }, mark: pot.water ? 'water' : null }, winter)
}

const sizeOf = (root: THREE.Object3D) => new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3())

const visible = (root: THREE.Object3D, camera: THREE.Camera) => {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && part.visible && part.material.visible && part.layers.test(camera.layers) && found.push(part))
  return found
}

const point = new THREE.Vector3()
function screenTall(meshes: THREE.Mesh[], camera: THREE.Camera) {
  let [low, high] = [Infinity, -Infinity]
  for (const mesh of meshes) {
    const positions = mesh.geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      const y = point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld).project(camera).y
      low = Math.min(low, y)
      high = Math.max(high, y)
    }
  }
  return high - low
}

const growingPlant = async (key: string) => {
  const plant = (await potOf(key, { w: 1, h: 1, sheltered: false, water: false })).getObjectByName(`plant-${key}`)
  assert(plant)
  return plant
}

// Baby brinjal is left out: the catalogue's 30 by 24 in against the peppers' 24 by 18 in puts their outlines only about
// 4% apart in height to width, so at its real size it is told apart by its purple stems instead.
const OUTLINED = BALCONY.filter((key) => key !== 'baby-brinjal')

test('growing, the four balcony peppers and okra stand in outlines of their own, each at least 15% apart in height to width', async () => {
  const ratios = await Promise.all(
    OUTLINED.map(async (key) => {
      const size = sizeOf(await growingPlant(key))
      return size.y / Math.max(size.x, size.z)
    }),
  )

  const sorted = [...ratios].sort((a, b) => a - b)
  sorted.slice(1).forEach((ratio, i) => expect(ratio / sorted[i]).toBeGreaterThanOrEqual(1.15))
  expect(ratios[OUTLINED.indexOf('okra')]).toBe(sorted[3])
  expect(ratios[OUTLINED.indexOf('chilli')]).toBeGreaterThan(ratios[OUTLINED.indexOf('capsicum')])
})

test('growing, only the baby brinjal of the balcony fruiting plants has purple in it', async () => {
  const purple = async (key: string) => {
    const plant = await growingPlant(key)
    let found = 0
    plant.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh) || !mesh.geometry.hasAttribute('color')) return
      const color = mesh.geometry.getAttribute('color')
      for (let i = 0; i < color.count; i++) if (color.getX(i) > color.getY(i) && color.getZ(i) > color.getY(i)) found++
    })
    return found
  }

  for (const key of OUTLINED) expect(await purple(key), key).toBe(0)
  expect(await purple('baby-brinjal')).toBeGreaterThan(0)
})

test('growing, a capsicum stands at its catalogue height, about as wide as its catalogue spread', async () => {
  const pot = await potOf('capsicum', { w: 1, h: 1, sheltered: false, water: false })
  const plant = pot.getObjectByName('plant-capsicum')
  assert(plant)
  const size = sizeOf(plant).divideScalar(plant.scale.x)
  const [height, spread] = [displayFeet(24) * 0.8, displayFeet(18) * 0.8]

  expect(size.y).toBeCloseTo(height, 2)
  expect(Math.max(size.x, size.z) / spread).toBeLessThan(1.15)
})

test.each([
  ['laptop', 1280 / 800],
  ['phone', 390 / 844],
])('on a %s at the closest zoom, a marker stands no more than a third as tall on screen as the plant it marks', async (_, aspect) => {
  for (const key of BALCONY) {
    const pot = await potOf(key, { w: 1, h: 1, sheltered: false, water: true })
    const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.3, 100)
    const eye = eyeFor({ x: 0, z: 0 }, nearestFor(aspect))
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const marker = pot.userData.marker
    sizeMarker(marker, 1)
    pot.updateMatrixWorld(true)
    const plant = pot.getObjectByName(`plant-${key}`)
    assert(plant)

    expect(screenTall(visible(marker, camera), camera)).toBeLessThanOrEqual(screenTall(visible(plant, camera), camera) / 3)
  }
})

test('a marker grows as the view draws back, so it still reads over the farm from afar', async () => {
  const pot = await potOf('banana-pepper', { w: 1, h: 1, sheltered: true, water: true })
  const marker = pot.userData.marker
  const tall = (zoom: number) => {
    sizeMarker(marker, zoom)
    return new THREE.Box3().setFromObject(marker).getSize(new THREE.Vector3()).y
  }

  expect(tall(1)).toBeLessThan(tall(Infinity) * 0.8)
  expect(tall(2.5)).toBeCloseTo(tall(Infinity))
})

test.each([
  ['laptop', 1280, 800],
  ['phone', 390, 844],
])('on a %s at the closest zoom, a marker over a seedling stands at least 20 px tall', async (_, width, height) => {
  for (const key of ['basil', 'chilli']) {
    const pot = await potOf(key, { w: 1, h: 1, sheltered: false, water: true }, { stage: 'seedling' })
    const camera = new THREE.PerspectiveCamera(FOV, width / height, 0.3, 100)
    const eye = eyeFor({ x: 0, z: 0 }, nearestFor(width / height))
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    const marker = pot.userData.marker
    sizeMarker(marker, 1)
    pot.updateMatrixWorld(true)

    expect((screenTall(visible(marker, camera), camera) * height) / 2).toBeGreaterThanOrEqual(20)
  }
})

test('a lone tomato in a pot two feet long is drawn as one tomato, as in a square pot', async () => {
  const meshes = async (w: number) => {
    const pot = await potOf('roma-tomato', { w, h: 1, sheltered: false, water: false }, { form: 'staked_vine' })
    const plant = pot.getObjectByName('plant-roma-tomato')
    assert(plant)
    return visible(plant, new THREE.Camera()).length
  }

  expect(await meshes(2)).toBe(await meshes(1))
})

test('a lone pothos in a pot three feet long fills at least half of its soil, planted along it', async () => {
  const pot = await potOf('marble-queen-pothos', { w: 3, h: 1, sheltered: false, water: false }, { form: 'trailing_vine' })
  pot.updateMatrixWorld(true)
  const soil = pot.getObjectByName('soil')
  const plant = pot.getObjectByName('plant-marble-queen-pothos')
  assert(soil && plant)
  const { min, max } = new THREE.Box3().setFromObject(soil)
  const CELLS = [24, 8]
  const cellOf = (x: number, z: number) =>
    [Math.floor(((x - min.x) / (max.x - min.x)) * CELLS[0]), Math.floor(((z - min.z) / (max.z - min.z)) * CELLS[1])]
  const inSoil = (i: number, j: number) => Math.hypot((i + 0.5) / CELLS[0] - 0.5, (j + 0.5) / CELLS[1] - 0.5) <= 0.5
  const covered = new Set<string>()
  for (const mesh of visible(plant, new THREE.Camera())) {
    const positions = mesh.geometry.getAttribute('position')
    for (let k = 0; k < positions.count; k++) {
      point.fromBufferAttribute(positions, k).applyMatrix4(mesh.matrixWorld)
      const [i, j] = cellOf(point.x, point.z)
      if (point.y > min.y && inSoil(i, j)) covered.add(`${i},${j}`)
    }
  }
  const cells = Array.from({ length: CELLS[0] * CELLS[1] }, (_, n) => inSoil(n % CELLS[0], Math.floor(n / CELLS[0]))).filter(Boolean)

  expect(covered.size / cells.length).toBeGreaterThanOrEqual(0.5)
})
