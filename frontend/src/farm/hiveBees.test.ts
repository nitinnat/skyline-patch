import { expect, test } from 'vitest'
import { rng } from '../world/plants/kit'
import { beeWeather, createForagers, hiveEntrances, PER_HIVE, REACH, STIR, stirLevel } from './hiveBees'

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
  expect(entrances[0]).toEqual({ x: 5, y: 0.33, z: 5.42, face: expect.closeTo(0) })
  expect(entrances[1].x).toBeCloseTo(9)
  expect(entrances[1].z).toBeCloseTo(8.58)
})

const run = (foragers: ReturnType<typeof createForagers>, seconds: number, flying: boolean) => {
  for (let t = 0; t < seconds; t += 0.05) foragers.step(0.05, flying)
}

test('in flying weather the bees go out to the blooms in reach and come back', () => {
  const foragers = createForagers(rng(1))
  const near = { x: 4, y: 0.6, z: 0 }
  foragers.inhabit([{ x: 0, y: 0.37, z: 0, face: 0 }], [near, { x: REACH + 5, y: 0.6, z: 0 }])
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
  foragers.inhabit([{ x: 0, y: 0.37, z: 0, face: 0 }], [{ x: 3, y: 0.6, z: 0 }])
  run(foragers, 6, true)
  expect(foragers.all.some(({ leg }) => leg !== 'in')).toBe(true)

  run(foragers, 30, false)

  expect(foragers.all.map(({ leg }) => leg)).toEqual(Array(PER_HIVE).fill('in'))
  expect(foragers.all.every(({ bee }) => bee.shown === 0)).toBe(true)
})

test('leaning in stirs the hive: the stir swells, holds and eases back to nothing', () => {
  expect(stirLevel(-1)).toBe(0)
  expect(stirLevel(0)).toBe(0)
  expect(stirLevel(1.5)).toBe(1)
  expect(stirLevel(STIR - 0.5)).toBeGreaterThan(0)
  expect(stirLevel(STIR - 0.5)).toBeLessThan(0.5)
  expect(stirLevel(STIR)).toBe(0)
})

test('the bees at home come out to fan on the landing board while the hive is stirred, and go back in after', () => {
  const foragers = createForagers(rng(3))
  const entrance = { x: 2, y: 0.33, z: 2, face: 0 }
  foragers.inhabit([entrance], [])
  foragers.stir(0)
  run(foragers, 1.5, false)

  const fanning = foragers.all.filter(({ bee }) => bee.shown === 1)
  expect(fanning).toHaveLength(PER_HIVE)
  for (const { bee } of fanning) {
    expect(Math.hypot(bee.x - entrance.x, bee.z - entrance.z)).toBeLessThan(0.2)
    expect(bee.heading).toBeCloseTo(Math.PI)
  }

  let fewer = PER_HIVE
  for (let t = 1.5; t < STIR + 0.5; t += 0.05) {
    foragers.step(0.05, false)
    const shown = foragers.all.filter(({ bee }) => bee.shown === 1).length
    expect(shown).toBeLessThanOrEqual(fewer)
    fewer = shown
  }
  expect(fewer).toBe(0)
  expect(foragers.stirOf(0)).toBe(0)
  expect(foragers.all.every(({ leg }) => leg === 'in')).toBe(true)
})
