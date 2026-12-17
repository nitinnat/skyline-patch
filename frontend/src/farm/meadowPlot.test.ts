import { expect, test } from 'vitest'
import type { Native } from '../api/types'
import { demoLandFarm, demoRestoration, server } from '../test/handlers'
import { only } from '../world/season'
import { worldLook } from '../world/palette'
import { authoredDetail, loadMeadowModels, NATIVE_KINDS } from './meadowModels'
import { hostsOf } from '../world/hosts'
import { welcome, VISITORS } from '../world/visitors'
import { buildFarmMeadow, flowerLook, meadowHosts, meadowPhase, pondEdgePlan, sownPlan, sproutedOn } from './meadowPlot'
import { dugPond, meadowFiles } from '../test/meadow'
import { serveModels } from '../test/models'

const [clover, hat] = demoRestoration.natives
const plot = demoLandFarm.land[0]

test.each([
  ['spring', '2026-04-20', '2026-05-11'],
  ['summer', '2026-07-01', '2026-07-22'],
  ['early autumn', '2026-09-10', '2026-10-01'],
  ['late autumn', '2026-10-20', '2027-03-01'],
  ['winter', '2026-12-15', '2027-03-01'],
  ['late winter', '2027-02-20', '2027-03-13'],
])('seed sown in %s comes up three weeks on, or with the spring', (_season, sown, sprouted) => {
  expect(sproutedOn(sown)).toBe(sprouted)
})

test.each([
  ['2026-04-20', '2026-05-01', 'sown'],
  ['2026-04-20', '2026-05-11', 'first-year'],
  ['2026-04-20', '2027-02-28', 'first-year'],
  ['2026-04-20', '2027-03-01', 'established'],
  ['2026-10-20', '2027-02-01', 'sown'],
  ['2026-10-20', '2027-06-01', 'first-year'],
  ['2026-10-20', '2028-03-01', 'established'],
  ['2026-07-01', '2031-07-01', 'established'],
] as const)('a meadow sown on %s is %s on %s', (sown, today, phase) => {
  expect(meadowPhase(sown, today)).toBe(phase)
})

test('an established native flowers in its bloom months, stands in seed after them and through winter, and leafs before', () => {
  const looks = Array.from({ length: 12 }, (_, i) => flowerLook(clover.bloom, i + 1))
  expect(looks).toEqual(['seed', 'seed', 'leaf', 'leaf', 'leaf', 'bloom', 'bloom', 'bloom', 'bloom', 'seed', 'seed', 'seed'])
  expect(flowerLook([8, 9, 10, 11, 12], 12)).toBe('bloom')
  expect(flowerLook([2, 3, 4, 5], 2)).toBe('bloom')
})

const kinds = (sown: string, natives: Native[], today: string) =>
  new Set(sownPlan(demoLandFarm, plot.rect, sown, natives, today).map(({ kind }) => kind))

test("a sown plot is bare grass until it sprouts, rosettes its first season, then flowers in each native's own months", () => {
  expect(kinds('2026-04-20', [clover, hat], '2026-05-01')).toEqual(new Set(['tuft']))
  const young = kinds('2026-04-20', [clover, hat], '2026-07-15')
  expect(young.has('rosette')).toBe(true)
  expect(kinds('2026-04-20', [clover, hat], '2027-07-15')).toEqual(new Set(['tall', 'blazingstar', 'blanket']))
  expect(kinds('2026-04-20', [clover, hat], '2027-05-15')).toEqual(new Set(['tall', 'rosette', 'blanket']))
  expect(kinds('2026-04-20', [clover, hat], '2027-12-15')).toEqual(new Set(['tall', 'seedhead']))
})

test('the plan is the same on every build, and a missed season changes nothing but the date', () => {
  const plan = () => sownPlan(demoLandFarm, plot.rect, '2026-04-20', [clover, hat], '2028-08-01')
  expect(plan()).toEqual(plan())
  expect(sownPlan(demoLandFarm, plot.rect, '2026-04-20', [clover, hat], '2030-08-01')).toEqual(plan())
})

test('the farm meadow grows the sown plot in place of its lawn, drawn from the authored wildflowers', async () => {
  serveModels('models/meadow/')
  server.use(meadowFiles())
  await loadMeadowModels()
  for (const kind of NATIVE_KINDS) expect(authoredDetail(kind), kind).toBeDefined()
  const look = worldLook(only('summer'))
  const meadows = { region: null, plots: [{ plot_key: plot.key, future: 'meadow' as const, sown_on: '2026-04-20' }], natives: [clover, hat], pondEdge: [], shrubs: [], today: '2027-07-15' }
  const lawn = buildFarmMeadow(demoLandFarm, { ...meadows, plots: [] }, look, [])
  const sown = buildFarmMeadow(demoLandFarm, meadows, look, [])
  const inPlot = (details: typeof lawn.details) =>
    details.filter(({ x, z }) => x >= plot.rect.x && x < plot.rect.x + plot.rect.w && z >= plot.rect.y && z < plot.rect.y + plot.rect.h)

  expect(inPlot(lawn.details).some(({ kind }) => kind === 'blazingstar')).toBe(false)
  expect(inPlot(sown.details).some(({ kind }) => kind === 'clover' || kind === 'daisy')).toBe(false)
  for (const kind of ['blazingstar', 'blanket'] as const) {
    const mesh = sown.meshes.find(({ name }) => name === `meadow-${kind}`)
    expect(mesh?.geometry.getAttribute('position').count).toBe(authoredDetail(kind)?.getAttribute('position').count)
    expect(mesh?.count).toBeGreaterThan(0)
  }
  expect(sown.group.getObjectByName('sown-soil')?.visible).toBe(false)
  lawn.dispose()
  sown.dispose()
})

test('fresh sown ground shows raked soil under its few blades', () => {
  const look = worldLook(only('spring'))
  const meadow = buildFarmMeadow(
    demoLandFarm,
    { region: null, plots: [{ plot_key: plot.key, future: 'meadow', sown_on: '2026-04-20' }], natives: [clover], pondEdge: [], shrubs: [], today: '2026-04-25' },
    look,
    [],
  )
  expect(meadow.group.getObjectByName('sown-soil')?.visible).toBe(true)
  meadow.dispose()
})

const commonMilkweed: Native = {
  symbol: 'ASSY',
  name: 'Common milkweed',
  latin: 'Asclepias syriaca',
  bloom: [6, 7, 8],
  colours: ['pink'],
  source: 'https://www.wildflower.org/plants/result.php?id_plant=ASSY',
  form: 'milkweed',
}
const sownMeadow = (today: string, future: 'meadow' | null = 'meadow') => ({
  plots: [{ plot_key: plot.key, future, sown_on: future && '2026-04-20' }],
  region: null,
  natives: [commonMilkweed, hat],
  pondEdge: [],
  shrubs: [],
  today,
})
const summerDay = { dark: 0, wet: 0, gust: 1, cold: false, season: 'summer' as const, month: 7 }
const monarch = VISITORS.find(({ key }) => key === 'monarch')
const drawn = (today: string, future?: 'meadow' | null) => {
  if (!monarch) throw new Error('no monarch')
  const hosts = hostsOf([], meadowHosts(demoLandFarm, sownMeadow(today, future)))
  return { hosts, welcome: welcome(monarch, { flowers: [], blooms: [], ground: [], shelter: [], perches: [], lamps: [], baths: [], ponds: [], arches: [], hosts, nests: [], hotels: [], logs: [], feeders: [], banks: [] }, summerDay) }
}

test('a sown meadow with milkweed in leaf draws a monarch in season, at its plants in the plot', () => {
  const { hosts, welcome } = drawn('2027-07-15')
  expect(welcome).toBe(true)
  const spots = hosts.get('Asclepias') ?? []
  expect(spots.length).toBeGreaterThan(0)
  expect(spots.every(({ plant, plantId }) => plant === `Meadow (${plot.name})` && plantId === null)).toBe(true)
  expect(spots.every(({ x, z }) => x >= plot.rect.x && x < plot.rect.x + plot.rect.w && z >= plot.rect.y && z < plot.rect.y + plot.rect.h)).toBe(true)
  expect(hosts.get('Ratibida')?.length).toBeGreaterThan(0)
  expect(drawn('2026-07-15').welcome).toBe(true)
})

test('a meadow in winter seed heads, one not yet sprouted, or a plot left as grass hosts no one', () => {
  expect(drawn('2027-12-15').hosts.size).toBe(0)
  expect(drawn('2027-12-15').welcome).toBe(false)
  expect(drawn('2026-05-01').hosts.size).toBe(0)
  expect(drawn('2027-07-15', null).hosts.size).toBe(0)
})

const pondFarm = dugPond(demoLandFarm)
const [cardinal, arrowhead] = demoRestoration.pond_edge
const water = new Set(pondFarm.land.flatMap(({ features }) => features.flatMap(([x, y, kind]) => (kind === 'd' ? [`${x},${y}`] : []))))
const near = ({ x, z }: { x: number; z: number }) =>
  [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => water.has(`${Math.floor(x) + dx},${Math.floor(z) + dy}`)))

test("a dug pond's edge grows the region's pond-edge natives on the grass round it, never in the water", () => {
  const edge = pondEdgePlan(pondFarm, [cardinal, arrowhead], '2026-08-10')
  expect(edge.length).toBeGreaterThan(30)
  expect(new Set(edge.map(({ kind }) => kind))).toEqual(new Set(['cardinal', 'arrowhead']))
  expect(edge.every(near)).toBe(true)
  expect(edge.some(({ x, z }) => water.has(`${Math.floor(x)},${Math.floor(z)}`))).toBe(false)
  expect(edge.every(({ x, z }) => pondFarm.layout.rows[Math.floor(z)][Math.floor(x)] === 'g')).toBe(true)
  expect(pondEdgePlan(demoLandFarm, [cardinal, arrowhead], '2026-08-10')).toEqual([])
})

test('pond-edge natives stand as reeds before their bloom months and as seed heads after them', () => {
  expect(new Set(pondEdgePlan(pondFarm, [arrowhead], '2026-05-10').map(({ kind }) => kind))).toEqual(new Set(['reeds']))
  expect(new Set(pondEdgePlan(pondFarm, [arrowhead], '2026-11-10').map(({ kind }) => kind))).toEqual(new Set(['seedhead']))
})
