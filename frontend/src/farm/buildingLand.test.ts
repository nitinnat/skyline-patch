import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import { demoFarm, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { freedUnder, resourcesOf } from '../test/resources'
import type { Stage } from '../world'
import { modelFiles } from '../world/modelFiles'
import { only } from '../world/season'
import { loadBuildingModels } from './buildingModels'
import { FarmScene3D } from './FarmScene3D'
import { TINT } from './farmModels'

vi.mock('../world/hero', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../world/hero')>()),
  buildHero: () => new Promise(() => {}),
}))

const AUTHORED = ['shed', 'shop'] as const

function serveBuildings() {
  serveModels('models/buildings/')
  server.use(
    http.get('*/models/buildings/:file', ({ params }) =>
      HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/buildings/${params.file}`)).buffer),
    ),
  )
}

const scenes: FarmScene3D[] = []
afterEach(() => scenes.splice(0).forEach((scene) => scene.dispose()))

function mount() {
  const stage: Stage = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(35, 800 / 600, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky() {},
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  const scene = new FarmScene3D(stage, canvas, structuredClone(demoFarm), { season: 'summer', progress: 0.5, mix: only('summer') })
  scenes.push(scene)
  const standing = (name: string) => {
    const found = stage.scene.getObjectByName(name)
    if (!found) throw new Error(`No ${name} stands on the farm`)
    return found
  }
  return { scene, standing }
}

const painted = (model: THREE.Object3D, material: THREE.Material) => {
  const found: THREE.Mesh[] = []
  model.traverse((part) => part instanceof THREE.Mesh && part.material === material && found.push(part))
  return found
}
const lights = (model: THREE.Object3D) => model.children.filter((child) => child instanceof THREE.PointLight)
const asks = () => vi.mocked(modelFiles.fetch).mock.calls.filter(([path]) => path.startsWith('models/buildings/')).length

test('with the models failing to load, the farm goes on drawing the buildings built in code', async () => {
  vi.mocked(modelFiles.fetch).mockImplementation(async (path) => {
    if (path.startsWith('models/buildings/')) throw new Error('offline')
    return new Response(null, { status: 404 })
  })
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { standing } = mount()
  const before = AUTHORED.map(standing)

  await loadBuildingModels()

  expect(AUTHORED.map(standing)).toEqual(before)
  expect(before.map((model) => painted(model, TINT))).toEqual([[], []])
  expect(before.every((model) => model.children.length > 3)).toBe(true)
  expect(warned.mock.calls.map(([message]) => message).sort()).toEqual(['[buildingModels] Could not load shed', '[buildingModels] Could not load shop'])
})

test('a model that failed to load is asked for again by the next farm, and the farm after that draws it', async () => {
  vi.mocked(modelFiles.fetch).mockImplementationOnce(async () => {
    throw new Error('offline')
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  serveBuildings()
  const asked = asks()
  await loadBuildingModels()
  expect(asks()).toBe(asked + 2)

  const { scene } = mount()
  scene.dispose()
  scenes.length = 0
  await loadBuildingModels()

  expect(asks()).toBe(asked + 3)
  const { standing } = mount()
  for (const name of AUTHORED) expect(painted(standing(name), TINT)).toHaveLength(2)
})

test('the first land of a page that waited for the models draws the authored buildings, and none built in code', async () => {
  serveBuildings()
  await loadBuildingModels()

  const { standing } = mount()

  expect(standing('shed').children).toHaveLength(4)
  expect(standing('shop').children).toHaveLength(5)
  for (const name of AUTHORED) {
    expect(painted(standing(name), TINT)).toHaveLength(2)
    expect(lights(standing(name))).toHaveLength(1)
  }
})

test('tearing the farm down frees the authored buildings, and the next farm draws them at once without asking again', async () => {
  serveBuildings()
  await loadBuildingModels()
  const first = mount()
  const models = AUTHORED.map(first.standing)
  const freed = models.map(freedUnder)

  first.scene.dispose()
  scenes.length = 0

  models.forEach((model, i) => expect([...resourcesOf(model)].filter((resource) => !freed[i].has(resource))).toEqual([TINT]))
  const asked = asks()
  const second = mount()
  for (const name of AUTHORED) expect(painted(second.standing(name), TINT)).toHaveLength(2)
  expect(asks()).toBe(asked)
})
