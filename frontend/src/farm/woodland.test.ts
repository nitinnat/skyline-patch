import * as THREE from 'three'
import { beforeEach, expect, test } from 'vitest'
import type { Shrub } from '../api/types'
import { demoLandFarm, demoRestoration } from '../test/handlers'
import { serveTrees } from '../test/trees'
import { only } from '../world/season'
import { openGround } from './meadow'
import { loadTreeModels } from './treeModels'
import { hostsOf } from '../world/hosts'
import { AUTUMN, buildWoodland, leafTint, shrubLook, woodlandHosts, woodlandPlan } from './woodland'

beforeEach(serveTrees)

const [dogwood, elder] = demoRestoration.shrubs
const toyon: Shrub = { ...dogwood, symbol: 'HEAR5', bloom: [4, 5, 6, 7, 8, 9], fruit: [9, 10, 11, 12], autumn: null, evergreen: true }
const redbud: Shrub = { ...dogwood, symbol: 'CECA4', form: 'redbud', bloom: [3, 4, 5], fruit: [9, 10] }
const east = demoLandFarm.land[0]
const months = (shrub: Shrub, season: (month: number) => Parameters<typeof shrubLook>[2]) =>
  Array.from({ length: 12 }, (_, i) => shrubLook(shrub, i + 1, season(i + 1)))
// The farm's seasons in the months the northern temperate year gives them.
const farmSeason = (month: number) => only(month <= 2 || month === 12 ? 'winter' : month <= 5 ? 'spring' : month <= 8 ? 'summer' : 'autumn')

test("a deciduous native flowers in its bloom months, fruits in its fruiting months and is bare once the farm's trees are", () => {
  expect(months(dogwood, farmSeason)).toEqual(['bare', 'bloom', 'bloom', 'bloom', 'bloom', 'bloom', 'leaf', 'fruit', 'fruit', 'fruit', 'leaf', 'bare'])
  expect(months(elder, farmSeason)).toEqual(['bare', 'bare', 'leaf', 'leaf', 'bloom', 'bloom', 'leaf', 'fruit', 'fruit', 'leaf', 'leaf', 'bare'])
})

test('an evergreen keeps its leaves and its fruit through the winter, and its fruit shows over its last flowers', () => {
  expect(months(toyon, farmSeason)).toEqual(['leaf', 'leaf', 'leaf', 'bloom', 'bloom', 'bloom', 'bloom', 'bloom', 'fruit', 'fruit', 'fruit', 'fruit'])
})

test("a redbud's flowers open on bare twigs in a late winter", () => {
  expect(shrubLook(redbud, 3, only('winter'))).toBe('bloom')
})

test("leaves turn the native's own autumn colour with the farm's autumn, and an evergreen stays green", () => {
  const tint = new THREE.Color()
  expect(leafTint(dogwood, only('autumn'), tint).getHex()).toBe(AUTUMN.red)
  expect(leafTint(elder, only('autumn'), tint).getHex()).toBe(AUTUMN.yellow)
  expect(leafTint(toyon, only('autumn'), tint).getHex()).toBe(leafTint(toyon, only('summer'), new THREE.Color()).getHex())
})

test("the edge is thickest along the farm's tree line, small trees at the line and shrubs grading out into open grass", () => {
  const plan = woodlandPlan(demoLandFarm, east.rect, [dogwood, elder])
  const { width, height } = demoLandFarm.layout
  const line = ({ x, y }: { x: number; y: number }) => Math.min(x - 2, width - 3 - x, y - 2, height - 3 - y)
  const near = plan.filter((at) => line({ x: Math.floor(at.x), y: Math.floor(at.y) }) < 2)
  const far = plan.filter((at) => line({ x: Math.floor(at.x), y: Math.floor(at.y) }) >= 2)
  expect(near.length).toBeGreaterThan(far.length / 2)
  expect(near.every(({ shrub }) => shrub === dogwood)).toBe(true)
  expect(far.every(({ shrub }) => shrub === elder)).toBe(true)
  expect(plan.every(({ x, y }) => line({ x: Math.floor(x), y: Math.floor(y) }) < 6)).toBe(true)
  expect(plan.every(({ x, y }) => openGround(demoLandFarm, { x: Math.floor(x), y: Math.floor(y) }))).toBe(true)
  expect(woodlandPlan(demoLandFarm, east.rect, [dogwood, elder])).toEqual(plan)
})

test('a woodland edge is drawn from the authored shrubs in their look of the month, only on land he owns and chose it for', async () => {
  await loadTreeModels()
  const owned = { ...demoLandFarm, land: demoLandFarm.land.map((land) => ({ ...land, owned: land.key === east.key })) }
  const plots = [{ plot_key: east.key, future: 'woodland' as const, sown_on: null }]
  const woodland = buildWoodland(owned, plots, [dogwood, elder], '2026-09-10', only('autumn'))
  const names = woodland.group.children.map(({ name }) => name)
  expect(names).toEqual(expect.arrayContaining(['woodland-native_shrub/2-fruit', 'woodland-native_shrub/4-fruit']))
  expect(names.some((name) => name.endsWith('-shadow'))).toBe(true)
  woodland.dispose()

  expect(buildWoodland(owned, [{ ...plots[0], future: 'meadow' }], [dogwood], '2026-09-10', only('autumn')).group.children).toHaveLength(0)
  const unowned = { ...demoLandFarm, land: demoLandFarm.land.map((land) => ({ ...land, owned: false })) }
  expect(buildWoodland(unowned, plots, [dogwood], '2026-09-10', only('autumn')).group.children).toHaveLength(0)
})

test('a woodland edge hosts by genus where its natives stand, in leaf; bare in winter it hosts no one', () => {
  const plots = [{ plot_key: east.key, future: 'woodland' as const, sown_on: null }]
  const hosts = hostsOf([], woodlandHosts(demoLandFarm, plots, [dogwood], '2026-07-10', only('summer')))
  const spots = hosts.get('Cornus') ?? []
  expect(spots.length).toBeGreaterThan(0)
  expect(spots.every(({ plant, plantId }) => plant === `Woodland edge (${east.name})` && plantId === null)).toBe(true)
  expect(woodlandHosts(demoLandFarm, plots, [dogwood], '2026-01-10', only('winter'))).toEqual([])
  expect(woodlandHosts(demoLandFarm, [{ ...plots[0], future: 'meadow' }], [dogwood], '2026-07-10', only('summer'))).toEqual([])
})
