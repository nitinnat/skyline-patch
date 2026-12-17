import { existsSync, readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, assert, beforeEach, expect, test, vi } from 'vitest'
import type { CatalogueItem, FarmOut, LandscapeTile, ShrubForm, WeatherNow } from '../api/types'
import { countDraws, type DrawCount } from '../test/drawCount'
import { demoAnimals, demoFarm, demoLandFarm, demoWeatherNow, fullTrays, server, withGreenhouse } from '../test/handlers'
import { serveModels } from '../test/models'
import type { Stage } from '../world'
import { loadHeroModel } from '../world/heroBody'
import { createLightRig, lightFor, SHADOW_ONLY } from '../world/light'
import { now, runMotion } from '../world/motion'
import { only, SEASONS, type Season } from '../world/season'
import type { SunPhase } from '../world/sun'
import * as wildlife from '../world/flock'
import { VISITORS } from '../world/visitors'
import { textureDecoder } from '../world/modelFiles'
import { plantModelReady } from '../world/plantModels'
import { foliageFor } from '../world/plants'
import { visitorAsset } from '../world/visitorModels'
import { FARM_BUDGET } from './budget'
import { buildingModelReady, PAINTED } from './buildingModels'
import { DECOR, loadDecorModels } from './decorModels'
import { FarmScene3D, type Where } from './FarmScene3D'
import { TINT } from './farmModels'
import { builtFurniture, furnitureModel, isFurniture } from './furnitureModels'
import { animatedModel } from './living'
import { isLiving, livingModel } from './livingModels'
import { builtSeasonal, isSeasonal, seasonalModel } from './seasonalModels'
import { freeForDecoration } from './grid'
import { footprint } from './turns'
import { canLandscape } from './landscape'
import { loadLandscapeModels } from './landscapeModels'
import { plantedBeds } from '../test/beds'
import { treeFiles } from '../test/trees'
import { decorFiles } from '../test/decor'
import { landscapingFiles } from '../test/landscaping'
import { yardFiles } from '../test/yards'
import { groundsFiles } from '../test/grounds'
import { loadGroundsModels } from './groundsModels'
import { potFiles } from '../test/pots'
import { dugPond, meadowFiles } from '../test/meadow'
import { catFiles } from '../test/cat'
import { heroFiles } from '../test/hero'
import { loadCatModel } from '../world/catBody'
import { loadHenModel } from './henBody'
import { loadTreeModels } from './treeModels'
import { loadYardModels, PAVED } from './yardModels'
import { loadPotModels } from './potModels'
import { tierFor } from './slim'
import { authoredDetail, DETAIL_KINDS, loadMeadowModels, NATIVE_KINDS } from './meadowModels'
import { type Meadows, NO_MEADOWS } from './meadowPlot'

beforeEach(() => serveModels())

const NIGHT = { elevation: -30, azimuth: 0, phase: 'night', day: 0, dusk: 0, night: 1 } as const
const NOON = { elevation: 60, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 } as const
const SKIES: Record<'storm' | 'clear' | 'clearNight', { sun: SunPhase; weather: WeatherNow }> = {
  storm: { sun: NIGHT, weather: { ...demoWeatherNow, condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4, is_day: false } },
  clear: { sun: NOON, weather: { ...demoWeatherNow, condition: 'clear', cloud_cover: 0, precipitation_in: 0, temperature_f: 84, is_day: true } },
  clearNight: { sun: NIGHT, weather: { ...demoWeatherNow, condition: 'clear', cloud_cover: 0, precipitation_in: 0, temperature_f: 67, is_day: false } },
}

// The species with authored models, grown in every pot, as the heaviest plants a pot can hold.
const AUTHORED = ['sweet-cherry', 'lemon', 'okra', 'capsicum', 'chilli', 'banana-pepper', 'baby-brinjal', 'grape-tomato', 'marble-queen-pothos']

// Every decoration placed, each on the same tile whichever of them `placed` keeps, and every cottage upgrade built.
function fullFarm(placed: (item: CatalogueItem) => boolean = () => true, base = demoFarm, homeLevel = base.home.length): FarmOut {
  const farm = structuredClone(base)
  farm.home_level = homeLevel
  const free = farm.layout.rows.flatMap((row, y) => [...row].map((_, x) => ({ x, y }))).filter((at) => freeForDecoration(farm, at))
  const [plant] = farm.pots[0].plants
  farm.pots[0].plants = [{ ...plant, catalogue_key: 'sweet-cherry', model: null, form: 'small_tree', stage: 'blooming' }]
  farm.pots.slice(1).forEach((pot, i) => {
    pot.plants = pot.plants.map((grown) => ({ ...grown, catalogue_key: AUTHORED[(i + 1) % AUTHORED.length] }))
  })
  farm.decorations = farm.catalogue
    .map(({ key }, i) => ({ id: i + 1, item_key: key, turns: 0, lit: true, ...free[Math.floor(((i + 0.5) * free.length) / farm.catalogue.length)] }))
    .filter((_, i) => placed(farm.catalogue[i]))
  for (const { item_key, x, y } of farm.decorations) assert(typeof x === 'number' && typeof y === 'number', `${item_key} has no free tile to stand on`)
  return farm
}

const GROUNDS = ['gravel', 'mulch', 'flagstone', 'brick', 'flower_border', 'gravel_path', 'stone_path']
const SCENERY = ['box_shrub', 'flowering_shrub', 'conifer', 'ornamental_tree']

// Every free grass tile landscaped: bands of each surface and path, a scenery plant on every few tiles, and hedges and
// edging along every other row of edges.
function landscaped(base: FarmOut): FarmOut {
  const farm = structuredClone(base)
  const laid: LandscapeTile[] = []
  farm.layout.rows.forEach((row, y) =>
    [...row].forEach((_, x) => {
      if (!canLandscape(farm, { x, y, layer: 'ground' })) return
      laid.push({ x, y, layer: 'ground', kind: GROUNDS[Math.floor(x / 3) % GROUNDS.length] })
      if ((x + y) % 4 === 0 && canLandscape(farm, { x, y, layer: 'plant' }))
        laid.push({ x, y, layer: 'plant', kind: SCENERY[Math.floor(x / 4) % SCENERY.length] })
      if (y % 2 === 0 && canLandscape(farm, { x, y, layer: 'edge_n' }))
        laid.push({ x, y, layer: 'edge_n', kind: y % 4 === 0 ? 'hedge' : 'edging' })
    }),
  )
  farm.landscape = laid
  return farm
}

function stageAt(width: number, height: number, sun: SunPhase) {
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(0xd7efff, 60, 160)
  scene.userData.sun = sun
  scene.userData.sunClock = sun.phase === 'night' ? { sinceRise: 15, sinceSet: 2 } : { sinceRise: 5, sinceSet: 12 }
  const rig = createLightRig(scene)
  const tickers = new Set<(dt: number) => void>()
  const stage: Stage = {
    scene,
    camera: new THREE.PerspectiveCamera(35, width / height, 0.05, 400),
    frame(box) {
      rig.fit(box.getCenter(new THREE.Vector3()), (box.getSize(new THREE.Vector3()).length() / 2) * 1.2)
      rig.apply(lightFor(sun))
    },
    pick: () => null,
    onTick(tick) {
      tickers.add(tick)
      return () => void tickers.delete(tick)
    },
    invalidate() {},
    setSky: (sky) => rig.apply(lightFor(sun, sky)),
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  const run = (seconds: number) => {
    const start = now()
    for (let t = 0; t < seconds; t += 1 / 30) {
      runMotion(start + t)
      for (const tick of [...tickers]) tick(1 / 30)
    }
  }
  return { stage, run }
}

const scenes: FarmScene3D[] = []
afterEach(() => scenes.splice(0).forEach((scene) => scene.dispose()))

vi.setConfig({ testTimeout: 30_000 })
vi.spyOn(textureDecoder, 'decode').mockResolvedValue(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))

type Measured = DrawCount & { tally: Map<string, DrawCount> }

// The triangles drawn in the view, shadow passes left out, under parts whose names match.
const seen = ({ tally }: Measured, part: RegExp) =>
  [...tally].reduce((sum, [key, { triangles }]) => (key.startsWith('view ') && part.test(key) ? sum + triangles : sum), 0)

const LANDSCAPE = /landscape-/
const TREES = /trees\/tree-|fruit-tree-/
const GREENHOUSE = /greenhouse/
const COTTAGE = /land\/cottage/
const SMOKE = /chimney-smoke/
const DECORATIONS = /living-/
const BEDS = /bed-crops/

// A ceiling on what something adds says nothing unless it was drawn: a thing that was never built adds no calls at all.
const drawsMore = (after: Measured, before: Measured, part: RegExp, what: string) =>
  expect(seen(after, part), `${what} should be drawn in the view`).toBeGreaterThan(seen(before, part))

async function measure(
  width: number,
  height: number,
  season: Season,
  farm = fullFarm(),
  view: 'home' | 'above' | 'nearest' | 'farthest' | 'whole' = 'home',
  react?: (scene: FarmScene3D) => void,
  sky: keyof typeof SKIES = 'storm',
  where: Where | null = null,
) {
  server.use(http.get('*/models/visitors/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/visitors/${params.file}`)).buffer),
  ))
  server.use(http.get('*/models/hen/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/hen/${params.file}`)).buffer),
  ))
  server.use(http.get('*/models/buildings/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/buildings/${params.file}`)).buffer),
  ))
  server.use(http.get('*/models/plants/*', ({ request }) => {
    const file = `public${new URL(request.url).pathname}`
    return existsSync(file) ? HttpResponse.arrayBuffer(new Uint8Array(readFileSync(file)).buffer) : new HttpResponse(null, { status: 404 })
  }))
  server.use(heroFiles(), treeFiles(), decorFiles(), yardFiles(), groundsFiles(), catFiles(), potFiles(), meadowFiles(), landscapingFiles())
  const plants = farm.pots.flatMap(({ plants }) => plants)
  await Promise.all([
    loadHeroModel(),
    loadTreeModels(),
    loadDecorModels(),
    loadLandscapeModels(),
    loadYardModels(),
    loadGroundsModels(),
    loadPotModels(),
    loadMeadowModels(),
    loadCatModel(),
    loadHenModel(),
    ...[...VISITORS.map(({ key }) => key), 'deer_mouse'].map(visitorAsset),
    ...['shed', 'shop', 'cottage', 'greenhouse'].map(buildingModelReady),
    ...plants.map((plant) => plantModelReady(plant, plant.stage, foliageFor(plant, { season, progress: 0.5, mix: only(season) }))),
  ])
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, width, height)
  const { stage, run } = stageAt(width, height, SKIES[sky].sun)
  const scene = new FarmScene3D(stage, canvas, farm, { season, progress: 0.5, mix: only(season) }, where)
  scenes.push(scene)
  stage.onTick((dt) => scene.tick(dt))
  scene.setWeather(SKIES[sky].weather)
  scene.frameHome()
  await expect.poll(() => stage.scene.getObjectByName('hero')?.children.length).toBe(1)
  for (const name of ['shed', 'shop', 'cottage'])
    expect(stage.scene.getObjectByName(name)?.children[0], `the ${name} measured is the authored one`).toHaveProperty('material', PAINTED)
  if (farm.layout.greenhouse)
    expect(stage.scene.getObjectByName('greenhouse')?.children[0]?.children[0], 'the greenhouse measured is the authored one').toHaveProperty('material', PAINTED)
  for (const name of ['railing', 'railing-post'])
    expect(stage.scene.getObjectByName(name), `the ${name} measured is the authored one`).toHaveProperty('material', TINT)
  for (const name of ['balcony-floor', 'farm-path'])
    expect(stage.scene.getObjectByName(name), `the ${name} measured is the authored one`).toHaveProperty('material', PAVED)
  const vessels: THREE.Object3D[] = []
  stage.scene.traverse((part) => part.name === 'vessel' && vessels.push(part))
  expect(vessels.length).toBeGreaterThan(0)
  for (const vessel of vessels) expect(vessel.getObjectByName('soil'), 'the pots measured are the authored ones').toHaveProperty('material.vertexColors', true)
  for (const kind of DETAIL_KINDS) expect(authoredDetail(kind), `the ${kind} measured is the authored one`).toBeDefined()
  for (const key of DECOR)
    if (isFurniture(key)) expect(furnitureModel(key), `the ${key} measured is the authored one`).not.toBe(builtFurniture(key))
    else if (isSeasonal(key)) expect(seasonalModel(key), `the ${key} measured is the authored one`).not.toBe(builtSeasonal(key))
    else if (isLiving(key)) expect(animatedModel(key), `the ${key} measured is the authored one`).not.toBe(livingModel(key))
    else expect(stage.scene.getObjectByName(key)?.children[0], `the ${key} measured is the authored one`).toHaveProperty('material', TINT)
  stage.scene.traverse((part) => {
    if (part instanceof THREE.InstancedMesh && part.name.startsWith('landscape-') && !part.layers.isEnabled(SHADOW_ONLY))
      expect(Math.min(...part.geometry.getAttribute('color').array), `the ${part.name} measured is the authored one`).toBeLessThan(1)
  })
  run(20)
  if (react) {
    react(scene)
    run(0.4)
  }
  if (view === 'farthest' || view === 'nearest') {
    scene.zoomBy(view === 'farthest' ? 1e6 : 1e-6)
    run(0.1)
  }
  if (view === 'whole') {
    scene.overview()
    run(4)
  }
  if (view === 'above') {
    const { width: across, height: deep } = farm.layout
    stage.camera.position.set(across / 2, Math.max(across, deep) * 1.6, deep * 1.3)
    stage.camera.lookAt(across / 2, 0, deep / 2)
    stage.camera.far = 400
    stage.camera.updateProjectionMatrix()
  }
  const authored: string[] = []
  const unnamed = new Set<string>()
  stage.scene.traverseVisible((part) => {
    if (part.name === 'deer_mouse' || VISITORS.some(({ key }) => key === part.name)) authored.push(part.name)
    let named: THREE.Object3D | null = part
    while (named && named !== stage.scene && !named.name) named = named.parent
    if (part instanceof THREE.Mesh && named === stage.scene) unnamed.add(`${part.geometry.type} ${part.geometry.index?.count ?? 0}`)
  })
  const tally = new Map<string, DrawCount>()
  const [close, closeTally] = [stage.camera.clone(), new Map<string, DrawCount>()]
  tierFor(close, 1)
  return {
    ...countDraws(stage.scene, stage.camera, tally),
    upClose: { ...countDraws(stage.scene, close, closeTally), tally: closeTally },
    visitors: authored.length,
    authored: authored.sort(),
    unnamed: [...unnamed].sort(),
    tally,
  }
}

test.each(
  SEASONS.flatMap((season) => [
    ['laptop', season, 1440, 900],
    ['phone', season, 390, 844],
  ] as const),
)('the full farm at night in heavy rain stays inside the draw budget on a %s in %s', async (_size, season, width, height) => {
  const { calls, triangles } = await measure(width, height, season)

  expect(
    calls <= FARM_BUDGET.calls && triangles <= FARM_BUDGET.triangles,
    `The farm draws ${calls} calls and ${triangles} triangles a frame, over the budget of ${FARM_BUDGET.calls} calls and ` +
      `${FARM_BUDGET.triangles} triangles in farm/budget.ts. Optimise it (instance, merge, share materials) or raise the ` +
      'budget on purpose in the PR.',
  ).toBe(true)
})

test.each(
  SEASONS.flatMap((season) => [
    ['laptop', season, 1440, 900],
    ['phone', season, 390, 844],
  ] as const),
)('with all its land bought and decorated the farm stays inside the draw budget on a %s in %s', async (_size, season, width, height) => {
  const { calls, triangles } = await measure(width, height, season, fullFarm(undefined, demoLandFarm))

  expect(
    calls <= FARM_BUDGET.calls && triangles <= FARM_BUDGET.triangles,
    `With all its land the farm draws ${calls} calls and ${triangles} triangles a frame, over the budget of ` +
      `${FARM_BUDGET.calls} calls and ${FARM_BUDGET.triangles} triangles in farm/budget.ts.`,
  ).toBe(true)
})

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('a clear summer noon with every attractor placed and its visitors out stays inside the draw budget on a %s', async (_size, width, height) => {
  const { calls, triangles, visitors } = await measure(width, height, 'summer', fullFarm(), 'home', undefined, 'clear')

  expect(visitors).toBeGreaterThan(4)
  expect(calls <= FARM_BUDGET.calls && triangles <= FARM_BUDGET.triangles, `${calls} calls and ${triangles} triangles`).toBe(true)
})

// Every plot but the pond sown as a meadow two summers ago, its natives and the pond edge's every form there is and
// every one of them in flower.
const everyForm = NATIVE_KINDS.flatMap((form) =>
  form === 'rosette' || form === 'seedhead' || form === 'reeds'
    ? []
    : [{ symbol: form, name: form, latin: form, bloom: [7], colours: [], source: 'https://www.wildflower.org/', form }],
)
const inBloom = (farm: FarmOut): Meadows => ({
  plots: farm.land.map(({ key }) => ({
    plot_key: key,
    future: key === 'brook_clearing' ? 'pond' : 'meadow',
    sown_on: key === 'brook_clearing' ? null : '2025-04-20',
  })),
  natives: everyForm,
  pondEdge: everyForm,
  shrubs: [],
  region: null,
  today: '2026-07-15',
})

// Every plot but the pond a woodland edge of every shrub form, each hung with fruit, its heaviest look.
const SHRUB_FORMS: ShrubForm[] = ['serviceberry', 'dogwood', 'redbud', 'elder', 'beautyberry', 'sumac']
const inFruit = (farm: FarmOut): Meadows => ({
  plots: farm.land.map(({ key }) => ({ plot_key: key, future: key === 'brook_clearing' ? 'pond' : 'woodland', sown_on: null })),
  natives: [],
  pondEdge: everyForm,
  shrubs: SHRUB_FORMS.map((form) => ({
    symbol: form,
    name: form,
    latin: form,
    bloom: [4],
    colours: ['white'],
    fruit: [7],
    fruit_colour: 'red',
    autumn: 'red',
    evergreen: false,
    sources: ['https://www.wildflower.org/'],
    form,
  })),
  region: null,
  today: '2026-07-15',
})

// A long mown trail through every plot: across near its top, then down nearly all its depth to the bench.
const trailed = (base: FarmOut): FarmOut => ({
  ...base,
  land: base.land.map((land) => {
    const { x, y, w, h } = land.rect
    const across = Array.from({ length: w - 2 }, (_, k): [number, number] => [x + 1 + k, y + 2])
    const down = Array.from({ length: h - 4 }, (_, k): [number, number] => [x + w - 2, y + 3 + k])
    return { ...land, trail: [...across, ...down].filter(([tx, ty]) => base.layout.rows[ty][tx] === 'g') }
  }),
})

test.each([
  ['laptop', 'home', 1440, 900],
  ['laptop', 'whole', 1440, 900],
  ['phone', 'home', 390, 844],
] as const)('with every plot a native meadow in full bloom with a trail through it, and the pond dug, the farm stays inside the draw budget on a %s, %s view', async (_size, view, width, height) => {
  const farm = fullFarm(undefined, trailed(dugPond(demoLandFarm)))
  const before = await measure(width, height, 'summer', farm, view)
  const after = await measure(width, height, 'summer', farm, view, (scene) => scene.setMeadows(inBloom(farm)))
  console.info(`[budget] meadows ${view} ${width}x${height}: ${before.calls} -> ${after.calls} calls, ${before.triangles} -> ${after.triangles} triangles`)

  drawsMore(after, before, /meadow-(coneflower|susan|lupine)/, 'the sown meadows')
  drawsMore(after, before, /meadow-(cardinal|iris|arrowhead)/, "the pond's edge")
  drawsMore(after, before, /mown-edge/, "the meadows' edges along their trails")
  expect(after.calls <= FARM_BUDGET.calls && after.triangles <= FARM_BUDGET.triangles, `${after.calls} calls and ${after.triangles} triangles`).toBe(true)
})

test.each([
  ['laptop', 'home', 1440, 900],
  ['laptop', 'whole', 1440, 900],
  ['phone', 'home', 390, 844],
] as const)('with every plot a woodland edge of every shrub in fruit, and the pond dug, the farm stays inside the draw budget on a %s, %s view', async (_size, view, width, height) => {
  const farm = fullFarm(undefined, dugPond(demoLandFarm))
  const before = await measure(width, height, 'summer', farm, view)
  const after = await measure(width, height, 'summer', farm, view, (scene) => scene.setMeadows(inFruit(farm)))
  console.info(`[budget] woodland ${view} ${width}x${height}: ${before.calls} -> ${after.calls} calls, ${before.triangles} -> ${after.triangles} triangles`)

  drawsMore(after, before, /woodland-native_shrub/, 'the woodland edges')
  expect(after.calls <= FARM_BUDGET.calls && after.triangles <= FARM_BUDGET.triangles, `${after.calls} calls and ${after.triangles} triangles`).toBe(true)
})

test('five plants reacting to their care at once stay inside the draw budget', async () => {
  const { calls, triangles } = await measure(1440, 900, 'summer', fullFarm(), 'home', (scene) => {
    scene.visit(1, 'water', 'watered')
    scene.visit(2, 'look_in', 'looked_ok')
    scene.visit(3, 'water', 'watered')
    scene.visit(4, 'bring_out', 'unsheltered')
    scene.visit(5, 'protect', 'sheltered')
    scene.resolveVisits()
  })

  expect(calls).toBeLessThanOrEqual(FARM_BUDGET.calls)
  expect(triangles).toBeLessThanOrEqual(FARM_BUDGET.triangles)
})

test.each(
  SEASONS.flatMap((season) => [
    ['laptop', season, 1440, 900],
    ['phone', season, 390, 844],
  ] as const),
)('a farm landscaped on every free tile, all its land bought, stays inside the draw budget on a %s in %s', async (_size, season, width, height) => {
  const before = await measure(width, height, season, fullFarm(undefined, demoLandFarm))
  const farm = landscaped(fullFarm(undefined, demoLandFarm))
  const after = await measure(width, height, season, farm)
  console.info(
    `[budget] landscaped ${season} ${width}x${height}: ${farm.landscape.length} spots, ${before.calls} -> ${after.calls} calls, ` +
      `${before.triangles} -> ${after.triangles} triangles`,
  )

  expect(farm.landscape.length).toBeGreaterThan(900)
  drawsMore(after, before, LANDSCAPE, 'the landscaping')
  expect(after.calls - before.calls).toBeLessThanOrEqual(40)
  expect(after.calls <= FARM_BUDGET.calls && after.triangles <= FARM_BUDGET.triangles, `${after.calls} calls and ${after.triangles} triangles`).toBe(true)
  expect(after.triangles, 'the worst case keeps a tenth of the triangle budget spare').toBeLessThanOrEqual(FARM_BUDGET.triangles * 0.9)
  expect(after.unnamed, 'every mesh is named, or sits in something named, so a budget report can say what it is').toEqual([])
})

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('the glass greenhouse, every bench full, adds no more than eight draw calls to the worst farm on a %s', async (_size, width, height) => {
  const before = await measure(width, height, 'summer', landscaped(fullFarm(undefined, demoLandFarm)), 'whole')
  const after = await measure(width, height, 'summer', landscaped(fullFarm(undefined, withGreenhouse(demoLandFarm, fullTrays))), 'whole')
  console.info(`[budget] greenhouse: ${before.calls} -> ${after.calls} calls, ${before.triangles} -> ${after.triangles} triangles`)

  drawsMore(after, before, GREENHOUSE, 'the greenhouse')
  expect(after.calls - before.calls).toBeLessThanOrEqual(8)
  expect(after.calls <= FARM_BUDGET.calls && after.triangles <= FARM_BUDGET.triangles * 0.9, `${after.calls} calls and ${after.triangles} triangles`).toBe(true)
  expect(after.unnamed).toEqual([])
})

test('the count is the same on every run', async () => {
  expect(await measure(1440, 900, 'autumn')).toEqual(await measure(1440, 900, 'autumn'))
})

test('the fully upgraded cottage, its chimney smoking at night, adds no more than eight draw calls', async () => {
  const before = await measure(1440, 900, 'winter', fullFarm(undefined, demoFarm, 0))
  const after = await measure(1440, 900, 'winter', fullFarm())
  console.info(`[budget] cottage: ${before.calls} calls and ${before.triangles} triangles plain, ${after.calls} and ${after.triangles} upgraded`)

  drawsMore(after, before, COTTAGE, 'the upgraded cottage')
  drawsMore(after, before, SMOKE, 'the chimney smoke')
  expect(after.calls - before.calls).toBeLessThanOrEqual(8)
})

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('every piece of garden furniture placed, seen over the whole farm, adds no draw calls on a %s', async (_size, width, height) => {
  const before = await measure(width, height, 'summer', fullFarm((item) => !isFurniture(item.key)), 'above')
  const after = await measure(width, height, 'summer', fullFarm(), 'above')
  console.info(`[budget] furniture: ${before.calls} calls and ${before.triangles} triangles before, ${after.calls} and ${after.triangles} with every piece`)

  drawsMore(after, before, DECORATIONS, 'the furniture')
  expect(after.calls).toBeLessThanOrEqual(before.calls)
})

const SKY_WATCH: CatalogueItem = { key: 'sky_watch', name: 'Sky-watch blanket', price: 340, level: 1, walkable: false, w: 2, h: 1, season: null }

test('the sky-watch blanket placed on the full farm is drawn, adds at most two draw calls and stays inside the budget', async () => {
  const farm = fullFarm()
  const watched = structuredClone({ ...farm, catalogue: [...farm.catalogue, SKY_WATCH] })
  const at = watched.layout.rows
    .flatMap((row, y) => [...row].map((_, x) => ({ x, y })))
    .find((spot) => footprint(SKY_WATCH, spot).every((tile) => freeForDecoration(watched, tile)))
  assert(at, 'the sky-watch blanket has room to lie')
  watched.decorations.push({ id: 999, item_key: SKY_WATCH.key, turns: 0, lit: true, ...at })
  const before = await measure(1440, 900, 'summer', farm, 'above')
  const after = await measure(1440, 900, 'summer', watched, 'above')
  console.info(`[budget] sky watch: ${before.calls} -> ${after.calls} calls, ${before.triangles} -> ${after.triangles} triangles`)

  drawsMore(after, before, /sky_watch/, 'the sky-watch blanket')
  expect(after.calls - before.calls).toBeLessThanOrEqual(2)
})

const MOTH_SHEET: CatalogueItem = { key: 'moth_sheet', name: 'Moth sheet', price: 280, level: 1, walkable: false, w: 1, h: 1, season: null }

test('the moth sheet placed on the full farm is drawn, adds at most three draw calls and stays inside the budget', async () => {
  const farm = fullFarm()
  const hung = structuredClone({ ...farm, catalogue: [...farm.catalogue, MOTH_SHEET] })
  const at = hung.layout.rows
    .flatMap((row, y) => [...row].map((_, x) => ({ x, y })))
    .find((spot) => freeForDecoration(hung, spot))
  assert(at, 'the moth sheet has room to hang')
  hung.decorations.push({ id: 998, item_key: MOTH_SHEET.key, turns: 0, lit: true, ...at })
  const before = await measure(1440, 900, 'summer', farm, 'above')
  const after = await measure(1440, 900, 'summer', hung, 'above')
  console.info(`[budget] moth sheet: ${before.calls} -> ${after.calls} calls, ${before.triangles} -> ${after.triangles} triangles`)

  drawsMore(after, before, /moth_sheet/, 'the moth sheet')
  expect(after.calls - before.calls).toBeLessThanOrEqual(3)
})

test.each(SEASONS)("placing all three of %s's pieces, seen over the whole farm, adds no more than six draw calls", async (season) => {
  const before = await measure(1440, 900, season, fullFarm((item) => !item.season), 'above')
  const after = await measure(1440, 900, season, fullFarm((item) => !item.season || item.season === season), 'above')
  console.info(`[budget] ${season}: ${before.calls} calls before, ${after.calls} with its three pieces`)

  drawsMore(after, before, DECORATIONS, `${season}'s pieces`)
  expect(after.calls - before.calls).toBeLessThanOrEqual(6)
})

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('two vegetable beds planted in every square beside a full greenhouse, on the worst farm, stay inside the draw budget on a %s', async (_size, width, height) => {
  const worst = fullFarm(undefined, withGreenhouse(demoLandFarm, fullTrays))
  const before = await measure(width, height, 'summer', landscaped(worst), 'whole')
  const after = await measure(width, height, 'summer', landscaped(plantedBeds(worst, 'blooming')), 'whole')
  console.info(`[budget] beds ${width}x${height}: ${before.calls} -> ${after.calls} calls, ${before.triangles} -> ${after.triangles} triangles`)

  drawsMore(after, before, BEDS, 'the planted beds')
  expect(after.calls - before.calls).toBeLessThanOrEqual(12)
  expect(after.calls <= FARM_BUDGET.calls && after.triangles <= FARM_BUDGET.triangles * 0.9, `${after.calls} calls and ${after.triangles} triangles`).toBe(true)
  expect(after.unnamed).toEqual([])
})

const worstFarm = () => landscaped(plantedBeds(fullFarm(undefined, withGreenhouse(demoLandFarm, fullTrays)), 'blooming'))

test.each([
  ['clearNight', []],
  ['clear', ['honeybee', 'bumblebee', 'flower_fly']],
  ['clear', ['green_darner', 'green_darner', 'green_darner']],
] as const)('the whole landscaped farm with its visitors out in %s (%j) stays inside the draw budget', async (sky, insects: readonly string[]) => {
  const createFlock = wildlife.createFlock
  const night = sky === 'clearNight'
  const keys = night ? ['great_horned_owl', 'eastern_cottontail', 'american_toad'] : ['northern_cardinal', 'monarch', 'gray_squirrel', 'green_frog']
  const byKind = new Map(VISITORS.flatMap(({ key, body }, index) => keys.includes(key) ? [[body, index]] : []))
  const mock = vi.spyOn(wildlife, 'createFlock').mockImplementation((...args) => {
    const flock = createFlock(...args)
    const step = flock.step
    flock.step = (...args) => {
      step(...args)
      for (const creature of flock.all) {
        const index = creature.kind === 'bee' && insects.length
          ? VISITORS.findIndex(({ key }) => key === insects[creature.index])
          : byKind.get(creature.kind)
        if (index === undefined || (night && creature.index > 0)) continue
        Object.assign(creature, { visitor: index, shown: 1, x: 8 + creature.index, y: 0.4, z: 10 })
      }
    }
    return flock
  })
  try {
    const { authored, calls, triangles } = await measure(1440, 900, 'summer', underCloth(worstFarm()), 'whole', undefined, sky)
    console.info(`[budget] visitors ${sky}: ${calls} calls, ${triangles} triangles; ${authored.join(', ')}`)
    expect([...new Set(authored)].sort()).toEqual([...new Set([...keys, ...insects])].sort())
    expect(calls <= FARM_BUDGET.calls && triangles <= FARM_BUDGET.triangles * 0.9, `${calls} calls and ${triangles} triangles`).toBe(true)
  } finally {
    mock.mockRestore()
  }
})

function underCloth(base: FarmOut): FarmOut {
  const farm = structuredClone(base)
  farm.pots = farm.pots.map((pot) => ({ ...pot, sheltered: pot.sheltered || farm.beds.some(({ pot_id }) => pot_id === pot.id) }))
  return farm
}

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('every vegetable bed under frost cloth on the worst farm stays inside the draw budget on a %s, a call a bed', async (_size, width, height) => {
  const worst = worstFarm()
  const covered = underCloth(worst)
  const after = await measure(width, height, 'summer', covered)
  const [open, under] = [await measure(width, height, 'summer', worst, 'above'), await measure(width, height, 'summer', covered, 'above')]
  console.info(`[budget] covered beds ${width}x${height}: ${after.calls} calls, ${after.triangles} triangles; whole farm ${open.calls} -> ${under.calls} calls`)

  expect(covered.beds.length).toBeGreaterThan(0)
  expect(under.calls - open.calls).toBe(covered.beds.length)
  expect(after.calls <= FARM_BUDGET.calls && after.triangles <= FARM_BUDGET.triangles * 0.9, `${after.calls} calls and ${after.triangles} triangles`).toBe(true)
  expect(after.unnamed).toEqual([])
})


test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('at the home view and the nearest zoom the worst farm draws no far version on a %s', async (_size, width, height) => {
  for (const view of ['home', 'nearest'] as const) {
    const { calls, triangles, upClose } = await measure(width, height, 'summer', underCloth(worstFarm()), view)
    console.info(`[budget] ${view} ${width}x${height}: ${calls} calls, ${triangles} triangles`)

    expect({ calls, triangles }).toEqual({ calls: upClose.calls, triangles: upClose.triangles })
  }
})

const heaviest = (tally: Map<string, DrawCount>, by: keyof DrawCount = 'calls', top = 12) =>
  [...tally]
    .sort((a, b) => b[1][by] - a[1][by])
    .slice(0, top)
    .map(([part, { calls, triangles }]) => `${part} ${calls} (${triangles})`)
    .join(', ')

test.each(
  SEASONS.flatMap((season) => [
    ['laptop', season, 1440, 900],
    ['phone', season, 390, 844],
  ] as const),
)('the worst farm, every bed under cloth, zoomed all the way out and over the whole farm stays inside the draw budget on a %s in %s', async (_size, season, width, height) => {
  for (const view of ['farthest', 'whole'] as const) {
    const { calls, triangles, tally, upClose } = await measure(width, height, season, underCloth(worstFarm()), view)
    console.info(
      `[budget] zoomed out (${view}) ${season} ${width}x${height}: ${calls} calls, ${triangles} triangles, ` +
        `${upClose.triangles} with the near versions; trees ${seen(upClose, TREES)} -> ${seen({ triangles, calls, tally }, TREES)}; ` +
        `most: ${heaviest(tally, 'triangles', 5)}`,
    )
    expect(calls, 'the far versions draw in place of the near ones, never beside them').toBe(upClose.calls)
    expect(seen({ triangles, calls, tally }, LANDSCAPE), 'the landscaping draws its far versions').toBeLessThan(seen(upClose, LANDSCAPE) * 0.65)
    expect(seen({ triangles, calls, tally }, TREES), 'the trees on the map draw their far versions').toBeLessThan(seen(upClose, TREES) * 0.95)

    expect(
      calls <= FARM_BUDGET.calls && triangles <= FARM_BUDGET.triangles * 0.9,
      `Seen ${view === 'whole' ? 'over the whole farm' : 'from the farthest zoom'} the farm draws ${calls} calls and ${triangles} ` +
        `triangles, over ${FARM_BUDGET.calls} calls or 90% of ${FARM_BUDGET.triangles} triangles. The most calls: ${heaviest(tally)}`,
    ).toBe(true)
  }
})

const heroDraws = (tally: Map<string, DrawCount>, pass: 'view' | 'shadow') =>
  [...tally].reduce(
    (sum, [key, { calls, triangles }]) => (key.startsWith(`${pass} hero`) ? { calls: sum.calls + calls, triangles: sum.triangles + triangles } : sum),
    { calls: 0, triangles: 0 },
  )

test.each([
  ['laptop', 1440, 900],
  ['phone', 390, 844],
] as const)('the gardener is one call of under 30,000 triangles and casts his shadow from a third of them in one more, on a %s', async (_size, width, height) => {
  for (const view of ['home', 'farthest'] as const) {
    const { tally } = await measure(width, height, 'summer', fullFarm(), view, undefined, 'clear')
    const [drawn, cast] = [heroDraws(tally, 'view'), heroDraws(tally, 'shadow')]
    console.info(`[budget] the gardener (${view}) ${width}x${height}: drawn ${drawn.calls} calls ${drawn.triangles} triangles, shadow ${cast.calls} calls ${cast.triangles} triangles`)

    expect(drawn).toMatchObject({ calls: 1 })
    expect(drawn.triangles).toBeGreaterThan(15_000)
    expect(drawn.triangles).toBeLessThan(30_000)
    expect(cast.triangles).toBeLessThan(drawn.triangles / 3)
    expect(cast.calls).toBe(1)
  }
})

test('three hunting bats over the established farm on a warm June night stay inside the draw budget', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-16T03:15:00Z'))
  try {
    const where = { latitude: 40, longitude: -90, timezone: 'UTC' }
    const farm = fullFarm(undefined, demoLandFarm)
    const before = await measure(1440, 900, 'summer', farm, 'above', (scene) => scene.setMeadows(NO_MEADOWS), 'clearNight')
    const after = await measure(1440, 900, 'summer', farm, 'above', (scene) => scene.setMeadows({ ...NO_MEADOWS, region: 'midwest' }), 'clearNight', where)
    console.info(`[budget] bats: ${before.calls} calls before, ${after.calls} with them out`)

    expect(after.authored.filter((key) => key.endsWith('_bat'))).toEqual(['big_brown_bat', 'big_brown_bat', 'eastern_red_bat'])
    expect(before.authored.filter((key) => key.endsWith('_bat'))).toEqual([])
    drawsMore(after, before, /bats\//, 'the bats')
    expect(after.calls - before.calls).toBeLessThanOrEqual(9)
    expect(after.calls).toBeLessThanOrEqual(FARM_BUDGET.calls)
    expect(after.triangles).toBeLessThanOrEqual(FARM_BUDGET.triangles)
  } finally {
    vi.useRealTimers()
  }
})

test('the one field mouse along the shed wall on an evening one comes stays inside the draw budget', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 16, 21, 30))
  try {
    const farm = fullFarm(undefined, demoLandFarm)
    const quiet = await measure(1440, 900, 'summer', farm, 'above', (scene) => scene.setMice(demoAnimals.mice), 'clearNight')
    const out = await measure(1440, 900, 'summer', farm, 'above', (scene) => scene.setMice({ ...demoAnimals.mice, tonight: true }), 'clearNight')
    console.info(`[budget] field mouse: ${quiet.calls} calls before, ${out.calls} with it out`)

    expect(quiet.authored).not.toContain('deer_mouse')
    expect(out.authored.filter((key) => key === 'deer_mouse')).toHaveLength(1)
    drawsMore(out, quiet, /deer_mouse/, 'the field mouse')
    expect(out.calls - quiet.calls).toBeLessThanOrEqual(2)
    expect(out.calls).toBeLessThanOrEqual(FARM_BUDGET.calls)
    expect(out.triangles).toBeLessThanOrEqual(FARM_BUDGET.triangles)
  } finally {
    vi.useRealTimers()
  }
})

test('a full swarm of fireflies over the established farm on a June evening adds one draw call', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-16T02:15:00Z'))
  try {
    const where = { latitude: 40, longitude: -90, timezone: 'UTC' }
    const farm = fullFarm(undefined, demoLandFarm)
    const before = await measure(1440, 900, 'summer', farm, 'above', (scene) => scene.setMeadows(NO_MEADOWS), 'clearNight', where)
    const after = await measure(1440, 900, 'summer', farm, 'above', (scene) => scene.setMeadows({ ...NO_MEADOWS, region: 'midwest' }), 'clearNight', where)
    console.info(`[budget] fireflies: ${before.calls} calls before, ${after.calls} with the swarm`)

    expect([...after.tally.keys()].filter((key) => key.startsWith('view ') && key.includes('fireflies'))).toHaveLength(1)
    expect(after.calls - before.calls).toBe(1)
    expect(after.calls).toBeLessThanOrEqual(FARM_BUDGET.calls)
  } finally {
    vi.useRealTimers()
  }
})
