import { expect, test } from 'vitest'
import { census, chilly, createFlock, FLEE, type Habitat, type Heard, REST, type Sky, type Spot } from './flock'
import { rng } from './plants/kit'

const grid = (y: number, from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step).flatMap((x) =>
    Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, k) => ({ x, y, z: from + k * step })),
  )

const habitat: Habitat = {
  flowers: grid(0.35, 0, 12, 1.5),
  ground: grid(0, 0, 12, 1),
  shelter: [
    { x: -2, y: 0, z: 0 },
    { x: -2, y: 0, z: 6 },
  ],
  perches: Array.from({ length: 13 }, (_, i) => ({ x: i, y: 0.8, z: -3 })),
  lamps: [
    { x: 2, y: 1.7, z: -4 },
    { x: 9, y: 1.6, z: -4 },
  ],
}

const DAY: Sky = { dark: 0, wet: 0, gust: 1, cold: false }
const NIGHT: Sky = { dark: 1, wet: 0, gust: 1, cold: false }
const RAIN: Sky = { dark: 0.1, wet: 0.6, gust: 1, cold: false }
const FAR: Spot = { x: 100, y: 0, z: 100 }

function world(seed = 7) {
  const flock = createFlock(habitat, rng(seed))
  const heard: Heard = { flutter: false, hum: false }
  let flutters = 0
  const run = (seconds: number, sky: Sky, hero: Spot = FAR) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      flock.step(1 / 30, sky, hero, heard)
      if (heard.flutter) flutters++
    }
  }
  const out = (kind: string) => flock.all.filter((c) => c.kind === kind && c.mode !== 'away' && c.mode !== 'leaving')
  return { flock, run, out, flutters: () => flutters }
}

test('the census follows the light and the weather', () => {
  expect(census(habitat, DAY)).toEqual({ butterfly: 4, bee: 3, bird: 3, moth: 0 })
  expect(census(habitat, RAIN)).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 0 })
  expect(census(habitat, { ...RAIN, wet: 0.7 })).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 0 })
  expect(census(habitat, NIGHT)).toEqual({ butterfly: 0, bee: 0, bird: 0, moth: 4 })
  expect(census(habitat, { ...NIGHT, wet: 1 })).toEqual({ butterfly: 0, bee: 0, bird: 0, moth: 0 })
  expect(census(habitat, { ...DAY, cold: true })).toEqual({ butterfly: 0, bee: 0, bird: 3, moth: 0 })
  expect(census(habitat, { ...NIGHT, cold: true })).toEqual({ butterfly: 0, bee: 0, bird: 0, moth: 0 })
  expect(census({ ...habitat, flowers: [], lamps: [] }, DAY)).toEqual({ butterfly: 0, bee: 0, bird: 3, moth: 0 })
})

test('insects stay in when the air is too cold to fly, and an unknown temperature keeps them out', () => {
  expect([41, 49, 50, 84].map(chilly)).toEqual([true, true, false, false])
  expect(chilly(null)).toBe(false)
})

test('a clear day fills the farm within a few seconds and the same seed tells the same story', () => {
  const a = world(3)
  const b = world(3)
  a.run(8, DAY)
  b.run(8, DAY)
  expect(a.out('butterfly')).toHaveLength(4)
  expect(a.out('bee')).toHaveLength(3)
  expect(a.out('bird').map(({ mode }) => mode)).toEqual(['ground', 'ground', 'ground'])
  expect(a.out('moth')).toHaveLength(0)
  expect(a.flock.all.map(({ x, z }) => [x, z])).toEqual(b.flock.all.map(({ x, z }) => [x, z]))
  for (const c of a.flock.all.filter(({ mode }) => mode !== 'away')) expect(c.shown).toBe(1)
})

test('a settled butterfly flutters off inside two tiles and stays put outside them', () => {
  const { flock, run } = world()
  run(30, DAY)
  const settled = flock.all.find((c) => c.kind === 'butterfly' && c.mode === 'settled')
  if (!settled) throw new Error('no butterfly settled')
  settled.wait = 60
  run(1 / 30, DAY, { x: settled.x + FLEE.butterfly + 0.1, y: 0, z: settled.z })
  expect(settled.mode).toBe('settled')
  const hero = { x: settled.x + FLEE.butterfly - 0.1, y: 0, z: settled.z }
  run(1 / 30, DAY, hero)
  expect(settled.mode).toBe('flying')
  run(10, DAY, hero)
  expect(Math.hypot(settled.x - hero.x, settled.z - hero.z)).toBeGreaterThan(FLEE.butterfly)
})

test('a bird flushes to a perch when the gardener comes close, then comes back down after resting', () => {
  const { flock, run, flutters } = world()
  run(8, DAY)
  const bird = flock.all.find((c) => c.kind === 'bird' && c.mode === 'ground')
  if (!bird) throw new Error('no bird on the ground')
  run(1 / 30, DAY, { x: bird.x + FLEE.bird + 0.2, y: 0, z: bird.z })
  expect(bird.mode).toBe('ground')
  const before = flutters()
  const hero = { x: bird.x + FLEE.bird - 0.2, y: 0, z: bird.z }
  run(1 / 30, DAY, hero)
  expect(bird.mode).toBe('flying')
  expect(flutters()).toBeGreaterThan(before)
  for (let t = 0; t < 8 && bird.mode === 'flying'; t += 1 / 30) run(1 / 30, DAY, hero)
  expect(bird.mode).toBe('perched')
  expect(bird.y).toBeCloseTo(0.8)
  run(REST.min - 0.5, DAY, FAR)
  expect(bird.mode).toBe('perched')
  for (let t = 0; t < REST.max - REST.min + 1 && bird.mode === 'perched'; t += 1 / 30) run(1 / 30, DAY, FAR)
  expect(bird.mode).toBe('flying')
  expect(bird.to.y).toBe(0)
  for (let t = 0; t < 4 && bird.mode === 'flying'; t += 1 / 30) run(1 / 30, DAY, FAR)
  expect(bird.mode).toBe('ground')
  expect(bird.y).toBeLessThan(0.1)
})

test('rain clears the insects and sends one bird under the trees; clear skies bring them back', () => {
  const { flock, run, out } = world()
  run(8, DAY)
  run(15, RAIN)
  expect(flock.all.filter((c) => c.kind === 'butterfly' || c.kind === 'bee').map(({ mode }) => mode)).toEqual(Array(7).fill('away'))
  const birds = out('bird')
  expect(birds).toHaveLength(1)
  expect(Math.min(...habitat.shelter.map((spot) => Math.hypot(spot.x - birds[0].x, spot.z - birds[0].z)))).toBeLessThan(1.2)
  run(10, DAY)
  expect(out('butterfly')).toHaveLength(4)
  expect(out('bird')).toHaveLength(3)
})

test('night sends the day creatures home and moths circle the lamps', () => {
  const { flock, run, out } = world()
  run(8, DAY)
  run(8, NIGHT)
  expect(out('butterfly')).toHaveLength(0)
  expect(out('bee')).toHaveLength(0)
  expect(out('bird')).toHaveLength(0)
  const moths = out('moth')
  expect(moths).toHaveLength(4)
  for (const moth of moths)
    expect(Math.min(...habitat.lamps.map((lamp) => Math.hypot(lamp.x - moth.x, lamp.y - moth.y, lamp.z - moth.z)))).toBeLessThan(0.6)
  expect(flock.all.filter((c) => c.mode === 'away').every((c) => c.shown === 0)).toBe(true)
})

test('birds flushed together land on different perches', () => {
  const { flock, run } = world(11)
  run(8, DAY)
  const birds = flock.all.filter((c) => c.kind === 'bird')
  const hero = { x: birds[0].x, y: 0, z: birds[0].z }
  for (const bird of birds) Object.assign(bird, { x: hero.x + 0.5, z: hero.z, mode: 'ground', hop: 1, wait: 5 })
  run(REST.min - 1, DAY, hero)
  expect(birds.map(({ mode }) => mode)).toEqual(['perched', 'perched', 'perched'])
  expect(new Set(birds.map(({ x, z }) => `${x.toFixed(1)},${z.toFixed(1)}`)).size).toBe(3)
})

test('with nobody about, birds hop up onto the fence posts now and then and come back down', () => {
  const { flock, run, flutters } = world()
  let perched = 0
  let grounded = 0
  for (let t = 0; t < 180; t++) {
    run(1, DAY)
    for (const bird of flock.all.filter((c) => c.kind === 'bird')) {
      if (bird.mode === 'perched') perched++
      if (bird.mode === 'ground') grounded++
    }
  }

  expect(perched).toBeGreaterThan(20)
  expect(grounded).toBeGreaterThan(perched)
  expect(flutters()).toBe(0)
})

test('in rain the birds stay down under the trees', () => {
  const { flock, run } = world()
  run(10, RAIN)
  let perched = 0
  for (let t = 0; t < 120; t++) {
    run(1, RAIN)
    perched += flock.all.filter((c) => c.kind === 'bird' && c.mode === 'perched').length
  }

  expect(perched).toBe(0)
})
