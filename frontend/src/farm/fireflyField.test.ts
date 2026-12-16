import * as THREE from 'three'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoLandFarm } from '../test/handlers'
import { createFireflyField, fireflyHabitat } from './fireflyField'
import { NO_MEADOWS } from './meadowPlot'

const WHERE = { latitude: 40, longitude: -90 }
const [east, ...rest] = demoLandFarm.land
const farm: FarmOut = {
  ...demoLandFarm,
  land: [
    { ...east, trail: [[40, 5], [41, 5], [42, 5]] },
    ...rest,
  ],
}
const grass = [
  ...Array.from({ length: 40 }, (_, i) => ({ x: 5 + (i % 8), y: 10 + Math.floor(i / 8) })),
  { x: 44, y: 10 },
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-16T02:15:00Z'))
})
afterEach(() => vi.useRealTimers())

test('fireflies rise over his open grass, along the long grass beside each mown trail and over a meadow once it is up', () => {
  const sown = { ...NO_MEADOWS, today: '2026-07-15', plots: [{ plot_key: east.key, future: 'meadow' as const, sown_on: '2025-04-20' }] }
  const { grass: lawn, edges, meadow, lamps } = fireflyHabitat(farm, sown, grass, [{ x: 1, y: 2, z: 3 }])
  expect(lawn).toHaveLength(40)
  expect(lawn[0]).toEqual({ x: 5.5, y: 0, z: 10.5 })
  expect(lamps).toEqual([{ x: 1, y: 2, z: 3 }])
  expect(edges.map(({ x, z }) => [x, z]).sort()).toEqual([[39.5, 5.5], [40.5, 4.5], [40.5, 6.5], [41.5, 4.5], [41.5, 6.5], [42.5, 4.5], [42.5, 6.5], [43.5, 5.5]].sort())
  expect(meadow).toHaveLength(east.rect.w * east.rect.h)
  const bare = fireflyHabitat(farm, { ...sown, today: '2025-04-25' }, grass, [])
  expect(bare.meadow).toEqual([])
  expect(bare.grass).toHaveLength(41)
})

test('walking up to the evening swarm meets the firefly once, and only once the guide is known', () => {
  const scene = new THREE.Scene()
  const field = createFireflyField(scene, WHERE, 1)
  field.inhabit(fireflyHabitat(farm, NO_MEADOWS, grass, []), 'midwest')
  const hero = { x: 8, y: 0, z: 12 }
  const evening = (from: number) => Array.from({ length: 800 }, (_, i) => field.tick(from + i / 100, { dark: 1, wet: 0, hero })).filter(Boolean).length
  expect(evening(0)).toBe(0)
  const swarm = scene.getObjectByName('fireflies')
  expect(swarm?.visible).toBe(true)
  field.know(['american_robin'])
  expect(evening(8)).toBe(1)
  expect(evening(16)).toBe(0)
  field.dispose()
  expect(scene.getObjectByName('fireflies')).toBeUndefined()
})

test('no swarm rises in rain, nor where the garden is not known', () => {
  const scene = new THREE.Scene()
  const field = createFireflyField(scene, WHERE, 1)
  field.inhabit(fireflyHabitat(farm, NO_MEADOWS, grass, []), 'midwest')
  field.tick(0, { dark: 1, wet: 0.6, hero: { x: 0, y: 0, z: 0 } })
  expect(scene.getObjectByName('fireflies')?.visible).toBe(false)
  const nowhere = createFireflyField(scene, null, 1)
  nowhere.inhabit(fireflyHabitat(farm, NO_MEADOWS, grass, []), 'midwest')
  nowhere.tick(0, { dark: 1, wet: 0, hero: { x: 0, y: 0, z: 0 } })
  expect(scene.children.every(({ visible }) => !visible)).toBe(true)
  field.dispose()
  nowhere.dispose()
})
