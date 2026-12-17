import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { Mesh, Object3D } from 'three'
import { expect, test } from 'vitest'
import { demoAnimals, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { rng } from './plants/kit'
import { createMouse, type Mice, mouseOut, proudMorning, shedSpots } from './shedWatch'
import { visitorAsset } from './visitorModels'

const night = (mouse: boolean, caught: boolean, tonight = false): Mice => ({
  ...demoAnimals.mice,
  nights: [{ night: '2026-05-02', mouse, caught }, ...demoAnimals.mice.nights.slice(1)],
  tonight,
})
const DAWN = { sinceRise: 0.4, sinceSet: 11 }
const LATE_MORNING = { sinceRise: 1.5, sinceSet: 12 }
const DUSK = { sinceRise: 13, sinceSet: 0.2 }
const evening = new Date(2026, 4, 3, 20, 30)
const smallHours = new Date(2026, 4, 3, 3, 0)

test('the cat sits out only the first hour of daylight, and only after a night it caught the mouse', () => {
  expect(proudMorning(night(true, true), DAWN)).toBe(true)
  expect(proudMorning(night(true, true), LATE_MORNING)).toBe(false)
  expect(proudMorning(night(true, true), DUSK)).toBe(false)
  expect(proudMorning(night(true, false), DAWN)).toBe(false)
  expect(proudMorning(night(false, false), DAWN)).toBe(false)
})

test('the mouse is out from dusk to dawn on a night one comes, and never by day', () => {
  expect(mouseOut(night(false, false, true), DUSK, evening)).toBe(true)
  expect(mouseOut(night(true, true, false), DUSK, evening)).toBe(false)
  expect(mouseOut(night(true, false, false), DUSK, smallHours)).toBe(true)
  expect(mouseOut(night(false, false, true), DUSK, smallHours)).toBe(false)
  expect(mouseOut(night(true, true, true), DAWN, evening)).toBe(false)
})

test('the mouse keeps to the wall in short dashes with stops between, turning back at the ends', () => {
  const { wall } = shedSpots({ x: 10, z: 4, w: 4, d: 3.4, door: 0.5 })
  const runner = createMouse(wall, rng(5))
  let stops = 0
  let moving = false
  const seen = { min: Infinity, max: -Infinity }
  for (let t = 0; t < 120; t += 1 / 30) {
    runner.step(1 / 30)
    const { x, z, goal, along } = runner.mouse
    expect(x).toBeCloseTo(wall.from.x)
    seen.min = Math.min(seen.min, z)
    seen.max = Math.max(seen.max, z)
    if (moving && goal === along) stops++
    moving = goal !== along
  }
  expect(seen.min).toBeGreaterThanOrEqual(wall.from.z - 1e-6)
  expect(seen.max).toBeLessThanOrEqual(wall.to.z + 1e-6)
  expect(seen.max - seen.min).toBeGreaterThan(1.5)
  expect(stops).toBeGreaterThan(20)
})

test('the field mouse is a small authored meshopt model in one draw call', async () => {
  serveModels('models/visitors/')
  const bytes = new Uint8Array(readFileSync('public/models/visitors/deer_mouse.glb')).buffer
  expect(new TextDecoder().decode(bytes)).toContain('meshopt_compression')
  server.use(http.get('*/models/visitors/deer_mouse.glb', () => HttpResponse.arrayBuffer(bytes)))
  const asset = await visitorAsset('deer_mouse')
  if (!asset) throw new Error('Missing the field mouse')
  const meshes: Mesh[] = []
  asset.create().body.traverse((node: Object3D) => {
    if (node instanceof Mesh) meshes.push(node)
  })
  expect(meshes).toHaveLength(1)
  expect((meshes[0].geometry.index?.count ?? 0) / 3).toBeLessThanOrEqual(4000)
})
