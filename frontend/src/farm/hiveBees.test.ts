import { expect, test } from 'vitest'
import { rng } from '../world/plants/kit'
import { beeWeather, createForagers, hiveEntrances, PER_HIVE, REACH } from './hiveBees'

const warm = { temperature_f: 70, wind_mph: 5 }

test('bees fly from 54°F in calm, dry daylight only', () => {
  expect(beeWeather(warm, 0, 0)).toBe(true)
  expect(beeWeather({ ...warm, temperature_f: 54 }, 0, 0)).toBe(true)
  expect(beeWeather({ ...warm, temperature_f: 53 }, 0, 0)).toBe(false)
  expect(beeWeather({ ...warm, temperature_f: null }, 0, 0)).toBe(false)
  expect(beeWeather({ ...warm, wind_mph: 16 }, 0, 0)).toBe(false)
  expect(beeWeather(warm, 0.4, 0)).toBe(false)
  expect(beeWeather(warm, 0, 0.8)).toBe(false)
})

test('the entrance is over the landing board, on the face the hive turns to', () => {
  const entrances = hiveEntrances([
    { key: 'beehive', x: 5, z: 5, turns: 0 },
    { key: 'bench', x: 0, z: 0, turns: 0 },
    { key: 'beehive', x: 9, z: 9, turns: 2 },
  ])

  expect(entrances).toHaveLength(2)
  expect(entrances[0]).toEqual({ x: 5, y: 0.33, z: 5.42 })
  expect(entrances[1].x).toBeCloseTo(9)
  expect(entrances[1].z).toBeCloseTo(8.58)
})

const run = (foragers: ReturnType<typeof createForagers>, seconds: number, flying: boolean) => {
  for (let t = 0; t < seconds; t += 0.05) foragers.step(0.05, flying)
}

test('in flying weather the bees go out to the blooms in reach and come back', () => {
  const foragers = createForagers(rng(1))
  const near = { x: 4, y: 0.6, z: 0 }
  foragers.inhabit([{ x: 0, y: 0.37, z: 0 }], [near, { x: REACH + 5, y: 0.6, z: 0 }])
  expect(foragers.all).toHaveLength(PER_HIVE)

  const visited = new Set<string>()
  for (let t = 0; t < 40; t += 0.05) {
    foragers.step(0.05, true)
    for (const f of foragers.all) if (f.leg === 'working') visited.add(`${f.to.x}`)
  }

  expect(visited).toEqual(new Set(['4']))
  expect(foragers.all.some(({ leg }) => leg === 'home' || leg === 'in')).toBe(true)
})

test('out of flying weather none leave, and those out come home', () => {
  const foragers = createForagers(rng(2))
  foragers.inhabit([{ x: 0, y: 0.37, z: 0 }], [{ x: 3, y: 0.6, z: 0 }])
  run(foragers, 6, true)
  expect(foragers.all.some(({ leg }) => leg !== 'in')).toBe(true)

  run(foragers, 30, false)

  expect(foragers.all.map(({ leg }) => leg)).toEqual(Array(PER_HIVE).fill('in'))
  expect(foragers.all.every(({ bee }) => bee.shown === 0)).toBe(true)
})
