import { expect, test } from 'vitest'
import { type CatHome, type CatMode, type CatSky, createCat, PACE } from './cat'
import type { Spot } from './flock'
import { rng } from './plants/kit'

const spot = (x: number, z: number): Spot => ({ x, y: 0, z })
const DAY: CatSky = { dark: 0, wet: 0 }
const FAR = spot(100, 100)

function home(route: CatHome['route'] = (_, to) => [to]): CatHome {
  return { sunny: [spot(2, 2), spot(8, 2), spot(5, 8), spot(9, 9)], porch: spot(5, -1), route }
}

function run(farm: ReturnType<typeof createCat>, seconds: number, sky: CatSky, hero = FAR, each?: () => void) {
  for (let t = 0; t < seconds; t += 1 / 30) {
    farm.step(1 / 30, sky, hero)
    each?.()
  }
}

test('by day it wanders between sunny spots, sits, naps and stretches before moving on', () => {
  const farm = createCat(home(), rng(4))
  const modes = new Set<CatMode>()
  const visited = new Set<string>()
  run(farm, 600, DAY, FAR, () => {
    modes.add(farm.cat.mode)
    if (farm.cat.mode === 'sit') visited.add(`${Math.round(farm.cat.x)},${Math.round(farm.cat.z)}`)
  })

  expect([...modes].sort()).toEqual(['nap', 'sit', 'stretch', 'walk'])
  expect(visited.size).toBeGreaterThan(2)
  for (const at of visited) expect(home().sunny.map(({ x, z }) => `${x},${z}`)).toContain(at)
})

test('it follows the route it is given rather than cutting across', () => {
  const detour = spot(5, 14)
  const farm = createCat(home((_, to) => [detour, to]), rng(2))
  let closest = Infinity
  run(farm, 120, DAY, FAR, () => {
    closest = Math.min(closest, Math.hypot(farm.cat.x - detour.x, farm.cat.z - detour.z))
  })

  expect(closest).toBeLessThan(0.2)
})

test('rain sends it trotting to the porch to sit tucked up, and when it stops it stretches and goes', () => {
  const farm = createCat(home(), rng(9))
  run(farm, 1, DAY)
  let fastest = 0
  run(farm, 40, { dark: 0, wet: 0.6 }, FAR, () => {
    fastest = Math.max(fastest, farm.cat.speed)
  })

  expect(fastest).toBeGreaterThan(PACE.walk * 1.5)
  expect(farm.cat.mode).toBe('loaf')
  expect(Math.hypot(farm.cat.x - 5, farm.cat.z + 1)).toBeLessThan(0.1)

  run(farm, 120, { dark: 0, wet: 0.6 })
  expect(farm.cat.mode).toBe('loaf')

  run(farm, 0.5, DAY)
  expect(farm.cat.mode).toBe('stretch')
  run(farm, 3, DAY)
  expect(farm.cat.mode).toBe('walk')
})

test('at night it sleeps on the porch until morning', () => {
  const farm = createCat(home(), rng(5))
  run(farm, 300, { dark: 1, wet: 0 })

  expect(farm.cat.mode).toBe('nap')
  expect(Math.hypot(farm.cat.x - 5, farm.cat.z + 1)).toBeLessThan(0.1)
})

test('it turns its head to the gardener and greets him once as he comes close', () => {
  const farm = createCat({ ...home(), sunny: [spot(2, 2)] }, rng(1))
  run(farm, 0.5, DAY)
  expect(farm.cat.mode).toBe('sit')

  let greetings = 0
  const count = () => void (greetings += Number(farm.cat.heard))
  run(farm, 1.5, DAY, spot(4, 2), count)
  expect(farm.cat.look).toBeCloseTo(Math.PI / 2 - farm.cat.heading, 1)
  expect(greetings).toBe(0)

  run(farm, 1, DAY, spot(3, 2), count)
  expect(greetings).toBe(1)
  expect(farm.cat.slowBlink).toBeGreaterThan(0)

  run(farm, 1, DAY, FAR, count)
  run(farm, 1, DAY, spot(3, 2), count)
  expect(greetings).toBe(2)
})

test('once there is a porch it naps there by day too, between its sunny spots', () => {
  const nook = spot(5, -1)
  const farm = createCat({ ...home(), nook }, rng(4))
  const naps = new Set<string>()
  run(farm, 900, DAY, FAR, () => {
    if (farm.cat.mode === 'nap') naps.add(Math.hypot(farm.cat.x - nook.x, farm.cat.z - nook.z) < 0.1 ? 'porch' : 'sunny')
  })

  expect([...naps].sort()).toEqual(['porch', 'sunny'])
})
