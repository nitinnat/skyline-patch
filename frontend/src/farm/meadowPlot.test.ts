import { expect, test } from 'vitest'
import type { Native } from '../api/types'
import { demoLandFarm, demoRestoration, server } from '../test/handlers'
import { only } from '../world/season'
import { worldLook } from '../world/palette'
import { authoredDetail, loadMeadowModels, NATIVE_KINDS } from './meadowModels'
import { buildFarmMeadow, flowerLook, meadowPhase, sownPlan, sproutedOn } from './meadowPlot'
import { meadowFiles } from '../test/meadow'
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
  const meadows = { plots: [{ plot_key: plot.key, future: 'meadow' as const, sown_on: '2026-04-20' }], natives: [clover, hat], today: '2027-07-15' }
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
    { plots: [{ plot_key: plot.key, future: 'meadow', sown_on: '2026-04-20' }], natives: [clover], today: '2026-04-25' },
    look,
    [],
  )
  expect(meadow.group.getObjectByName('sown-soil')?.visible).toBe(true)
  meadow.dispose()
})
