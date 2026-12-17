import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { batPath } from '../world/batFlight'
import { visitorAsset } from '../world/visitorModels'
import { createBatField } from './batField'

const WHERE = { latitude: 40, longitude: -90 }
const pond = [{ x: 10, y: 0.32, z: 10 }]
const lawn = { x: 30, y: 0, z: 4 }

beforeEach(() => {
  serveModels('models/visitors/')
  server.use(http.get('*/models/visitors/:file', ({ params }) =>
    HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/models/visitors/${params.file}`)).buffer),
  ))
  vi.useFakeTimers({ toFake: ['Date'] })
  // A warm June night, an hour and three quarters after the sun set.
  vi.setSystemTime(new Date('2026-06-16T03:15:00Z'))
})
afterEach(() => vi.useRealTimers())

async function night(where: typeof WHERE | null = WHERE) {
  await Promise.all([visitorAsset('big_brown_bat'), visitorAsset('eastern_red_bat')])
  const scene = new THREE.Scene()
  const field = createBatField(scene, where, 1)
  await Promise.resolve()
  field.inhabit(pond, lawn, 'midwest')
  field.feel(68)
  return { scene, field }
}

const flying = (scene: THREE.Scene) => scene.getObjectByName('bats')?.children.map(({ name }) => name).sort()

test('two big brown bats hunt low over the pond and a red bat high over the grass, beating their wings', async () => {
  const { scene, field } = await night()
  field.tick(0, 0.016, { wet: 0, hero: { x: 0, y: 0, z: 0 } })
  expect(flying(scene)).toEqual(['big_brown_bat', 'big_brown_bat', 'eastern_red_bat'])
  const bats = scene.getObjectByName('bats')?.children ?? []
  for (const bat of bats.filter(({ name }) => name === 'big_brown_bat')) expect(Math.hypot(bat.position.x - 10, bat.position.z - 10)).toBeLessThan(6.5)
  const red = bats.find(({ name }) => name === 'eastern_red_bat')
  expect(Math.hypot((red?.position.x ?? 0) - 30, (red?.position.z ?? 0) - 4)).toBeLessThan(8)
  const wing = red?.getObjectByName('LeftWing')
  const before = wing?.rotation.z
  field.tick(0.04, 0.04, { wet: 0, hero: { x: 0, y: 0, z: 0 } })
  expect(wing?.rotation.z).not.toBeCloseTo(before ?? 0)
  field.dispose()
  expect(scene.getObjectByName('bats')).toBeUndefined()
})

test('walking under a bat not in the guide meets it once, and only once the guide is known', async () => {
  const { scene, field } = await night()
  const far = { x: -50, y: 0, z: -50 }
  field.tick(0, 0.016, { wet: 0, hero: far })
  const bat = scene.getObjectByName('big_brown_bat')
  const under = { x: bat?.position.x ?? 0, y: 0, z: bat?.position.z ?? 0 }
  expect(field.tick(0, 0.016, { wet: 0, hero: under })).toBeNull()
  field.know(['american_robin'])
  expect(field.tick(0, 0.016, { wet: 0, hero: far })).toBeNull()
  expect(field.tick(0, 0.016, { wet: 0, hero: under })).toBe('big_brown_bat')
  expect(field.tick(0, 0.016, { wet: 0, hero: under })).toBeNull()
  field.dispose()
})

test('the bats go in out of the rain, and none fly where the garden is not known', async () => {
  const { scene, field } = await night()
  field.tick(0, 0.016, { wet: 0, hero: { x: 0, y: 0, z: 0 } })
  field.tick(1, 0.016, { wet: 0.6, hero: { x: 0, y: 0, z: 0 } })
  expect(scene.getObjectByName('bats')?.visible).toBe(false)
  const nowhere = await night(null)
  nowhere.field.tick(0, 0.016, { wet: 0, hero: { x: 0, y: 0, z: 0 } })
  expect(flying(nowhere.scene)).toEqual([])
  field.dispose()
  nowhere.field.dispose()
})

test('a hunting bat loops round its home, the red bat higher, dropping now and then in a spiral', () => {
  const home = { x: 0, y: 0, z: 0 }
  const path = (flight: 'low' | 'high') => Array.from({ length: 600 }, (_, i) => batPath(i / 10, 0.3, home, flight))
  const low = path('low')
  const high = path('high')
  for (const at of low) {
    expect(Math.hypot(at.x, at.z)).toBeLessThan(4.5)
    expect(at.y).toBeGreaterThan(0.8)
  }
  const median = (heights: number[]) => heights.sort((a, b) => a - b)[heights.length >> 1]
  expect(median(high.map(({ y }) => y))).toBeGreaterThan(median(low.map(({ y }) => y)) + 1.5)
  expect(Math.min(...high.map(({ y }) => y))).toBeLessThan(1.6)
  expect(Math.min(...high.map(({ y }) => y))).toBeGreaterThan(0.3)
})
