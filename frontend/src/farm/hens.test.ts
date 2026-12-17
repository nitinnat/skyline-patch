import { expect, test } from 'vitest'
import { rng } from '../world/plants/kit'
import { coops, createFlock, type Flock, GRAIN_REACH, grainIn, henSky, MOST_COOPS, onFarm, PER_COOP, ROOST_SUN } from './hens'

const DAY = { night: false, wet: false }
const NIGHT = { night: true, wet: false }
const RAIN = { night: false, wet: true }

const run = (flock: Flock, seconds: number, sky = DAY) => {
  for (let t = 0; t < seconds; t += 0.05) flock.step(0.05, sky)
}
const modes = (flock: Flock) => flock.hens.map(({ mode }) => mode)

test('the hens roost once the real sun is past civil dusk, and rain keeps them under cover', () => {
  expect(henSky({ elevation: 4 }, 0)).toEqual(DAY)
  expect(henSky({ elevation: ROOST_SUN + 0.1 }, 0).night).toBe(false)
  expect(henSky({ elevation: ROOST_SUN - 0.1 }, 0).night).toBe(true)
  expect(henSky(undefined, 0).night).toBe(false)
  expect(henSky({ elevation: 20 }, 0.3)).toEqual(RAIN)
  expect(henSky({ elevation: 20 }, 0.01).wet).toBe(false)
})

test('by day the flock walks, pecks and looks about inside the run, and never leaves the ground', () => {
  const flock = createFlock(rng(1))
  expect(flock.hens).toHaveLength(PER_COOP)
  const seen = new Set<string>()
  for (let t = 0; t < 120; t += 0.05) {
    flock.step(0.05, DAY)
    for (const hen of flock.hens) {
      seen.add(hen.mode)
      expect(hen.y).toBe(0)
      expect(hen.x).toBeGreaterThanOrEqual(0.3)
      expect(hen.x).toBeLessThanOrEqual(1.28)
      expect(Math.abs(hen.z)).toBeLessThanOrEqual(0.8)
    }
  }
  expect(seen).toEqual(new Set(['walk', 'peck', 'stand']))
})

test('at dusk every hen walks up the ramp one after another and goes in', () => {
  const flock = createFlock(rng(2))
  run(flock, 5)
  let highest = 0
  const inAt: number[] = []
  for (let t = 0; t < 40; t += 0.05) {
    flock.step(0.05, NIGHT)
    for (const [i, hen] of flock.hens.entries()) {
      highest = Math.max(highest, hen.y)
      if (hen.mode === 'in' && inAt[i] === undefined) inAt[i] = t
    }
  }

  expect(modes(flock)).toEqual(Array(PER_COOP).fill('in'))
  expect(highest).toBeCloseTo(0.47)
  expect(new Set(inAt).size).toBe(PER_COOP)
  run(flock, 30, NIGHT)
  expect(modes(flock)).toEqual(Array(PER_COOP).fill('in'))
})

test('in rain the hens settle in the dry under the house, and come out to the run when it stops', () => {
  const flock = createFlock(rng(3))
  run(flock, 5)
  run(flock, 40, RAIN)

  expect(modes(flock)).toEqual(Array(PER_COOP).fill('settle'))
  for (const hen of flock.hens) {
    expect(hen.x).toBeLessThan(-0.6)
    expect(hen.z).toBeLessThan(0.55)
    expect(hen.heading).toBe(0)
  }

  run(flock, 40)
  for (const hen of flock.hens) {
    expect(hen.mode).not.toBe('settle')
    expect(hen.x).toBeGreaterThanOrEqual(0.3)
  }
})

test('a flock in for the night stays in through a rainy morning and comes down the ramp on a dry day', () => {
  const flock = createFlock(rng(4))
  run(flock, 40, NIGHT)
  run(flock, 60, RAIN)
  expect(modes(flock)).toEqual(Array(PER_COOP).fill('in'))

  let onRamp = false
  for (let t = 0; t < 40; t += 0.05) {
    flock.step(0.05, DAY)
    onRamp ||= flock.hens.some(({ y, mode }) => mode === 'walk' && y > 0.1 && y < 0.4)
  }
  expect(onRamp).toBe(true)
  for (const hen of flock.hens) {
    expect(hen.mode).not.toBe('in')
    expect(hen.y).toBe(0)
    expect(hen.x).toBeGreaterThanOrEqual(0.3)
  }
})

test('hens stand where the henhouse is placed and turn with it, in no more than two henhouses', () => {
  const placed = coops([
    { key: 'henhouse', x: 10, z: 5, turns: 0 },
    { key: 'beehive', x: 0, z: 0, turns: 0 },
    { key: 'henhouse', x: 20, z: 5, turns: 1 },
    { key: 'henhouse', x: 30, z: 5, turns: 0 },
  ])

  expect(placed).toHaveLength(MOST_COOPS)
  expect(onFarm(placed[0], { x: 1, y: 0.2, z: 0.5 })).toEqual({ x: 11, y: 0.2, z: 5.5 })
  const turned = onFarm(placed[1], { x: 1, y: 0, z: 0 })
  expect(turned.x).toBeCloseTo(20)
  expect(turned.z).toBeCloseTo(6)
})

test('hens in reach of thrown grain hurry over and peck at it, then go back to their day', () => {
  const flock = createFlock(rng(5))
  run(flock, 5)
  const grain = { x: 1.1, y: 0, z: 0.2 }

  expect(flock.scatter(grain)).toBe(PER_COOP)
  run(flock, 4)
  for (const hen of flock.hens) {
    expect(hen.mode).toBe('peck')
    expect(Math.hypot(hen.x - grain.x, hen.z - grain.z)).toBeLessThan(0.2)
  }

  run(flock, 30)
  expect(flock.hens.some(({ x, z }) => Math.hypot(x - grain.x, z - grain.z) > 0.3)).toBe(true)
  expect(flock.hens.every(({ meal }) => meal === 0)).toBe(true)
})

test('grain out of reach, or thrown while the hens are in for the night, is ignored', () => {
  const flock = createFlock(rng(6))
  run(flock, 5)
  const before = flock.hens.map(({ route }) => [...route])
  expect(flock.scatter({ x: 1.28 + GRAIN_REACH + 0.5, y: 0, z: 0 })).toBe(0)
  expect(flock.hens.map(({ route }) => route)).toEqual(before)

  run(flock, 40, NIGHT)
  expect(flock.scatter({ x: 0.8, y: 0, z: 0 })).toBe(0)
  run(flock, 10, NIGHT)
  expect(modes(flock)).toEqual(Array(PER_COOP).fill('in'))
})

test('grain thrown from beside a henhouse lands in its run, turned as the henhouse is', () => {
  const coop = { x: 10, z: 5, yaw: Math.PI / 2 }
  const spot = grainIn(coop, onFarm(coop, { x: 0.8, y: 0, z: 3 }))
  expect(spot.x).toBeCloseTo(0.8)
  expect(spot.z).toBeCloseTo(0.28)
  expect(grainIn(coop, onFarm(coop, { x: 0.9, y: 0, z: -0.2 }))).toMatchObject({ x: expect.closeTo(0.9), z: expect.closeTo(-0.2) })
})
