import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { PantryJar, WeatherNow } from '../api/types'
import { buildingModelReady } from '../farm/buildingModels'
import { loadLandscapeModels } from '../farm/landscapeModels'
import { loadTreeModels } from '../farm/treeModels'
import { countDraws } from '../test/drawCount'
import { furnitureFiles } from '../test/furniture'
import { demoFarm, demoToday, demoWeatherNow, fullTrays, server } from '../test/handlers'
import { heroFiles } from '../test/hero'
import { serveLandscaping } from '../test/landscaping'
import { serveModels } from '../test/models'
import { serveTrees } from '../test/trees'
import type { Stage } from '../world'
import { loadHeroModel } from '../world/heroBody'
import { createLightRig, lightFor } from '../world/light'
import { only } from '../world/season'
import type { SunPhase } from '../world/sun'
import { INTERIOR_BUDGET } from './budget'
import { INDOOR_LIGHT, InteriorScene } from './InteriorScene'
import type { InteriorKey } from './plan'
import { INTERIORS } from './registry'
import { loadRoomModels } from './roomModels'
import { SHELF_SLOTS } from './shed'
import { setPantry } from '../kitchen/pantry'
import { SLOTS } from '../kitchen/rootingJars'
import { FRAME_KEY, setFrames } from '../workshop/framePictures'
import { gridOf } from './furniture'

const SUMMER = { season: 'summer' as const, progress: 0.5, mix: only('summer') }

const FOLDERS = ['models/hero/', 'models/interiors/', 'models/furniture/', 'models/buildings/', 'models/kitchen/', 'models/workshop/']
beforeEach(() => serveModels(...FOLDERS))

const NIGHT: SunPhase = { elevation: -30, azimuth: 0, phase: 'night', day: 0, dusk: 0, night: 1 }
const NOON: SunPhase = { elevation: 35, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 }
const STORM: WeatherNow = { ...demoWeatherNow, condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4, temperature_f: 38 }
const CLEAR: WeatherNow = { ...demoWeatherNow, condition: 'clear', cloud_cover: 0, precipitation_in: 0, temperature_f: 70 }

// A cottage furnished about as fully as it fits: furniture, rugs, pictures and curtains in both rooms.
const FURNISHED: [string, number, number, number][] = [
  ['braided_rug', 2, 2, 0], ['coffee_table', 2, 2, 0], ['sofa', 2, 4, 2], ['armchair', 5, 2, 1], ['side_table', 5, 1, 0],
  ['floor_lamp', 1, 4, 0], ['plant_stand', 0, 1, 0], ['tall_clock', 7, 0, 0], ['landscape', 0, 4, 3], ['round_mirror', 7, 4, 1],
  ['wall_clock', 0, 1, 3], ['linen_curtains', 6, 0, 0], ['velvet_curtains', 0, 3, 3], ['dining_table', 10, 3, 0],
  ['dining_chair', 10, 2, 0], ['dining_chair', 11, 4, 2], ['kitchen_dresser', 12, 1, 0], ['butcher_block', 9, 1, 0],
  ['striped_runner', 9, 4, 0], ['wood_stove', 13, 4, 0], ['wall_shelf', 8, 4, 3], ['botanical_prints', 13, 5, 1],
  ['bookshelf', 4, 5, 0], ['upright_piano', 9, 5, 0], ['blanket_chest', 6, 3, 0], ['kitchen_stool', 8, 2, 0],
]
const furnished = FURNISHED.map(([item_key, x, y, turns], k) => ({ id: 100 + k, item_key, interior: 'cottage' as const, x, y, turns }))
// Three pantry shelves in the kitchen, holding sixty of the larder's batches in every kind of vessel.
const pantried = [
  ...furnished,
  ...[[10, 0, 0], [12, 2, 3], [8, 3, 1]].map(([x, y, turns], k) => ({ id: 300 + k, item_key: 'pantry_shelf', interior: 'cottage' as const, x, y, turns })),
]
const JARS: PantryJar[] = Array.from({ length: 60 }, (_, k) => ({
  id: k + 1,
  name: `Batch ${k + 1}`,
  method: 'pickled-peppers',
  vessel: (['jar', 'bunch', 'bottle', 'crock', 'jar'] as const)[k % 5],
  plant_key: 'chilli',
  color: ['#d42a1e', '#4f9a3a', '#f2d23a'][k % 3],
  made_on: '2026-08-01',
  made_real: false,
}))
// Eight pressed-flower frames of three pressings each, hung on the walls the furnished cottage leaves free.
const hungWalls = new Set(furnished.filter(({ item_key }) => ['landscape', 'round_mirror', 'wall_clock', 'wall_shelf', 'botanical_prints'].includes(item_key)).map(({ x, y, turns }) => `${x},${y},${turns}`))
const FRAMED = gridOf(INTERIORS.cottage.plan, [], INTERIORS.cottage.hung)
  .walls.filter(({ x, y, turns }) => !hungWalls.has(`${x},${y},${turns}`))
  .slice(0, 8)
  .map((at, k) => ({ id: 400 + k, item_key: FRAME_KEY, interior: 'cottage' as const, ...at }))
const FRAMES = FRAMED.map(({ id }, k) => ({
  id: k + 1,
  furniture_id: id,
  made_on: '2026-07-01',
  flowers: [0, 1, 2].map((n) => ({ id: k * 3 + n + 1, name: 'Wildflowers', gathered_on: '2026-06-01', plant: null })),
}))
// A cutting rooting in a jar in every place on the kitchen sill.
const [basil] = demoToday.areas[0].pots[0].plants
const ROOTING = SLOTS.map((_, k) => ({ log_id: k + 1, method: 'cutting' as const, on: '2026-06-10', plant: { ...basil, growing: true } }))
// A shed with every shelf full, the heaviest decorations first.
const HEAVIEST = ['gazebo', 'fountain', 'pergola', 'hammock_stand', 'porch_swing', 'pond', 'armillary', 'heron_statue', 'string_lights', 'bistro_set']
const crammed = Array.from({ length: SHELF_SLOTS }, (_, k) => ({ id: 200 + k, item_key: HEAVIEST[k % HEAVIEST.length], x: null, y: null, turns: 0, lit: true }))

const scenes: InteriorScene[] = []
afterEach(() => scenes.splice(0).forEach((scene) => scene.dispose()))
vi.setConfig({ testTimeout: 30_000 })

async function measure(width: number, height: number, level: number, sun: SunPhase, weather: WeatherNow, full = false, building: InteriorKey = 'cottage', pantry = false, framed = false) {
  server.use(
    heroFiles(),
    http.get('*/models/:folder/:file', ({ params }) =>
      ['interiors', 'buildings', 'kitchen', 'workshop'].includes(String(params.folder))
        ? HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/${params.folder}/${params.file}`)).buffer)
        : undefined,
    ),
    furnitureFiles(),
  )
  serveTrees()
  serveLandscaping()
  serveModels(...FOLDERS, 'models/trees/', 'models/landscaping/')
  await Promise.all([loadHeroModel(), loadRoomModels(), buildingModelReady('greenhouse'), loadTreeModels(), loadLandscapeModels()])
  const scene3 = new THREE.Scene()
  scene3.userData.sun = sun
  const rig = createLightRig(scene3)
  const stage: Stage = {
    scene: scene3,
    camera: new THREE.PerspectiveCamera(35, width / height, 0.05, 400),
    frame(box) {
      rig.fit(box.getCenter(new THREE.Vector3()), (box.getSize(new THREE.Vector3()).length() / 2) * 1.2)
      rig.apply(lightFor(sun, undefined, INDOOR_LIGHT))
    },
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky: (sky) => rig.apply(lightFor(sun, sky, INDOOR_LIGHT)),
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, width, height)
  const farm = {
    ...structuredClone(demoFarm),
    home_level: level,
    furniture: framed ? [...furnished, ...FRAMED] : pantry ? pantried : full ? furnished : demoFarm.furniture,
    greenhouse: { ...demoFarm.greenhouse, trays: full ? fullTrays : [] },
    rooting: full ? ROOTING : [],
    hung_bunches: full ? 12 : 0,
  }
  setPantry(pantry ? JARS : [])
  setFrames(framed ? FRAMES : [])
  const scene = new InteriorScene(stage, canvas, INTERIORS[building], full ? { ...farm, decorations: crammed } : farm, SUMMER)
  scenes.push(scene)
  scene.setWeather(weather)
  await expect.poll(() => scene3.getObjectByName('hero')?.children.length).toBe(1)
  for (let t = 0; t < 8; t += 1 / 30) scene.tick(1 / 30)
  return countDraws(stage.scene, stage.camera)
}

test.each([
  ['laptop', 0, 'night in a storm', 1440, 900, NIGHT, STORM],
  ['laptop', 4, 'night in a storm', 1440, 900, NIGHT, STORM],
  ['laptop', 4, 'a clear noon', 1440, 900, NOON, CLEAR],
  ['phone', 4, 'night in a storm', 390, 844, NIGHT, STORM],
  ['phone', 4, 'a clear noon', 390, 844, NOON, CLEAR],
] as const)('the cottage inside stays inside its draw budget on a %s at home level %i, %s', async (_size, level, _sky, width, height, sun, weather) => {
  const { calls, triangles } = await measure(width, height, level, sun, weather)
  console.info(`[budget] cottage inside, ${width}x${height}, level ${level}: ${calls} calls and ${triangles} triangles`)

  expect(
    calls <= INTERIOR_BUDGET.calls && triangles <= INTERIOR_BUDGET.triangles,
    `The cottage inside draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${INTERIOR_BUDGET.calls} calls and ${INTERIOR_BUDGET.triangles} triangles in interior/budget.ts.`,
  ).toBe(true)
})

test.each([
  ['laptop', 0, 1440, 900],
  ['laptop', 1, 1440, 900],
  ['laptop', 2, 1440, 900],
  ['laptop', 3, 1440, 900],
  ['laptop', 4, 1440, 900],
  ['phone', 0, 390, 844],
  ['phone', 1, 390, 844],
  ['phone', 2, 390, 844],
  ['phone', 3, 390, 844],
  ['phone', 4, 390, 844],
] as const)('the cottage furnished in every room stays inside its draw budget on a %s at home level %i, at night in a storm', async (_size, level, width, height) => {
  const { calls, triangles } = await measure(width, height, level, NIGHT, STORM, true)
  console.info(`[budget] cottage furnished, ${width}x${height}, level ${level}: ${calls} calls and ${triangles} triangles`)

  expect(
    calls <= INTERIOR_BUDGET.calls && triangles <= INTERIOR_BUDGET.triangles,
    `The furnished cottage draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${INTERIOR_BUDGET.calls} calls and ${INTERIOR_BUDGET.triangles} triangles in interior/budget.ts.`,
  ).toBe(true)
})

test.each([
  ['shed', 'laptop', 1440, 900, NIGHT, STORM],
  ['shed', 'phone', 390, 844, NOON, CLEAR],
  ['shop', 'laptop', 1440, 900, NIGHT, STORM],
  ['shop', 'phone', 390, 844, NOON, CLEAR],
  ['greenhouse', 'laptop', 1440, 900, NIGHT, STORM],
  ['greenhouse', 'phone', 390, 844, NOON, CLEAR],
] as const)('the %s inside, every shelf, display and bench full, stays inside its draw budget on a %s', async (building, _size, width, height, sun, weather) => {
  const { calls, triangles } = await measure(width, height, 4, sun, weather, true, building)
  console.info(`[budget] ${building} full, ${width}x${height}: ${calls} calls and ${triangles} triangles`)

  expect(
    calls <= INTERIOR_BUDGET.calls && triangles <= INTERIOR_BUDGET.triangles,
    `The full ${building} draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${INTERIOR_BUDGET.calls} calls and ${INTERIOR_BUDGET.triangles} triangles in interior/budget.ts.`,
  ).toBe(true)
})

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('the furnished cottage with sixty jars on three pantry shelves stays inside its draw budget on a %s', async (_size, width, height) => {
  const { calls, triangles } = await measure(width, height, 4, NIGHT, STORM, true, 'cottage', true)
  console.info(`[budget] cottage with sixty jars, ${width}x${height}: ${calls} calls and ${triangles} triangles`)

  expect(
    calls <= INTERIOR_BUDGET.calls && triangles <= INTERIOR_BUDGET.triangles,
    `The cottage with sixty jars draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${INTERIOR_BUDGET.calls} calls and ${INTERIOR_BUDGET.triangles} triangles in interior/budget.ts.`,
  ).toBe(true)
})

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('the furnished cottage with eight pressed-flower frames hung stays inside its draw budget on a %s', async (_size, width, height) => {
  expect(FRAMED).toHaveLength(8)
  const { calls, triangles } = await measure(width, height, 4, NIGHT, STORM, true, 'cottage', false, true)
  console.info(`[budget] cottage with eight frames, ${width}x${height}: ${calls} calls and ${triangles} triangles`)

  expect(
    calls <= INTERIOR_BUDGET.calls && triangles <= INTERIOR_BUDGET.triangles,
    `The cottage with eight frames draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${INTERIOR_BUDGET.calls} calls and ${INTERIOR_BUDGET.triangles} triangles in interior/budget.ts.`,
  ).toBe(true)
})

test('the count is the same on every run', async () => {
  expect(await measure(1440, 900, 4, NIGHT, STORM)).toEqual(await measure(1440, 900, 4, NIGHT, STORM))
})
