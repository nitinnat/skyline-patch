import { expect, test } from 'vitest'
import { createMeetings } from './behaviour'
import { type CatHome, type CatMode, type CatSky, createCat, PACE, RUB_REACH, SPRING } from './cat'
import { type Creature, createFlock, type Habitat, type Heard, type Sky, type Spot } from './flock'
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

test('by day it wanders between sunny spots, sits, naps, grooms, rolls over and stretches before moving on', () => {
  const farm = createCat(home(), rng(4))
  const modes = new Set<CatMode>()
  const visited = new Set<string>()
  run(farm, 600, DAY, FAR, () => {
    modes.add(farm.cat.mode)
    if (farm.cat.mode === 'sit') visited.add(`${Math.round(farm.cat.x)},${Math.round(farm.cat.z)}`)
  })

  expect([...modes].sort()).toEqual(['groom', 'nap', 'roll', 'sit', 'stretch', 'walk'])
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

test('out of view it only sits, naps and wanders', () => {
  const farm = createCat(home(), rng(4))
  const modes = new Set<CatMode>()
  for (let t = 0; t < 900; t += 1 / 30) {
    farm.step(1 / 30, DAY, FAR, false)
    modes.add(farm.cat.mode)
  }
  expect([...modes].sort()).toEqual(['nap', 'sit', 'stretch', 'walk'])
})

test('rolled over beside the gardener it takes a belly rub, and nowhere else', () => {
  const farm = createCat({ ...home(), sunny: [spot(2, 2)] }, rng(4))
  const beside = spot(2 + RUB_REACH - 0.2, 2)
  expect(farm.rub(beside)).toBe(false)
  for (let t = 0; t < 900 && farm.cat.mode !== 'roll'; t += 1 / 30) farm.step(1 / 30, DAY, FAR)
  expect(farm.cat.mode).toBe('roll')
  expect(farm.rub(spot(2 + RUB_REACH + 0.2, 2))).toBe(false)
  expect(farm.rub(beside)).toBe(true)
  expect(farm.cat.rub).toBeGreaterThan(0)
  run(farm, 1, DAY, beside)
  expect(farm.cat.mode).toBe('roll')
})

test('called by day it walks over, sits beside him facing him and greets him; asleep or far off it stays put', () => {
  const farm = createCat({ ...home(), sunny: [spot(2, 2)] }, rng(4))
  const hero = spot(6, 2)
  expect(farm.call(hero, 3)).toBe(false)
  expect(farm.call(hero, 10)).toBe(true)
  let heard = false
  run(farm, 15, DAY, hero, () => {
    heard ||= farm.cat.heard
  })
  expect(farm.cat.mode).toBe('sit')
  expect(Math.hypot(farm.cat.x - hero.x, farm.cat.z - hero.z)).toBeCloseTo(0.7, 1)
  expect(Math.abs(Math.atan2(hero.x - farm.cat.x, hero.z - farm.cat.z) - farm.cat.heading)).toBeLessThan(0.1)
  expect(heard).toBe(true)

  run(farm, 120, { dark: 1, wet: 0 })
  expect(farm.cat.mode).toBe('nap')
  expect(farm.call(spot(5, 0), 10)).toBe(false)
})

const grid = (y: number, step: number) =>
  Array.from({ length: 11 / step }, (_, i) => i * step).flatMap((x) => Array.from({ length: 11 / step }, (_, k) => ({ x, y, z: k * step })))
const WILD: Habitat = {
  flowers: grid(0.35, 2),
  blooms: grid(0.35, 2),
  ground: grid(0, 1),
  shelter: [],
  perches: Array.from({ length: 12 }, (_, i) => ({ x: i, y: 0.8, z: -3 })),
  lamps: [],
  baths: [],
  ponds: [],
  arches: [],
  hosts: new Map(),
  banks: [],
  nests: [],
  hotels: [],
  logs: [],
  feeders: [],
}
const SKY: Sky = { dark: 0, wet: 0, gust: 1, cold: false, season: 'summer', month: 6 }

// The cat and the flock stepped together, as the farm does, sharing their meetings.
function together(seed: number) {
  const meetings = createMeetings()
  const flock = createFlock(WILD, rng(seed), meetings)
  const farm = createCat(home(), rng(seed + 1), { creatures: flock.all, meetings })
  const heard: Heard = { flutter: false, hum: false, met: null, laid: null }
  const springs: { prey: Creature; was: string; then: string; flutter: boolean; far: number }[] = []
  let caught = false
  for (let t = 0; t < 1200; t += 1 / 30) {
    const meeting = farm.cat.meeting
    const prey = farm.cat.prey
    const stalking = meeting?.phase === 'stalk'
    farm.step(1 / 30, DAY, FAR)
    flock.step(1 / 30, SKY, FAR, heard)
    if (stalking && meeting?.phase !== 'stalk' && meeting?.phase !== 'gone' && prey)
      springs.push({ prey, was: meeting.kind, then: prey.mode, flutter: heard.flutter, far: Math.hypot(prey.x - farm.cat.x, prey.z - farm.cat.z) })
    if (farm.cat.mode === 'pounce' && prey && prey.mode === 'ground' && Math.hypot(prey.x - farm.cat.x, prey.z - farm.cat.z) < 0.2) caught = true
  }
  return { springs, caught, meetings }
}

test('it stalks a bird feeding on the ground and springs at it, and the bird always flushes as it springs', () => {
  const { springs, caught } = together(5)
  const chases = springs.filter(({ was }) => was === 'chase')
  expect(chases.length).toBeGreaterThan(0)
  for (const chase of chases) {
    expect(chase.prey.kind).toBe('bird')
    expect(chase.then).toBe('flying')
    expect(chase.flutter).toBe(true)
    expect(chase.far).toBeLessThan(SPRING + 0.3)
  }
  expect(caught).toBe(false)
})

test('it swats at a butterfly settled near it, and the butterfly flies off as the paw comes up', () => {
  const { springs, meetings } = together(5)
  const swats = springs.filter(({ was }) => was === 'swat')
  expect(swats.length).toBeGreaterThan(0)
  for (const swat of swats) {
    expect(swat.prey.kind).toBe('butterfly')
    expect(swat.then).toBe('flying')
  }
  expect(meetings.open.every(({ kind }) => kind === 'bath')).toBe(true)
})

test('kept at a post it walks there and sits facing out, comes back after being called away, and goes on with its day once let go', () => {
  const farm = createCat(home(), rng(6))
  const post = { at: spot(6, 5), face: 0 }
  run(farm, 2, DAY)
  farm.keep(post)
  run(farm, 40, DAY)
  expect(farm.cat.mode).toBe('sit')
  expect(Math.hypot(farm.cat.x - 6, farm.cat.z - 5)).toBeLessThan(0.1)
  expect(farm.cat.heading).toBeCloseTo(0, 1)

  let away = 0
  run(farm, 120, DAY, FAR, () => {
    away = Math.max(away, Math.hypot(farm.cat.x - 6, farm.cat.z - 5))
  })
  expect(away).toBeLessThan(0.1)

  const hero = spot(9, 8)
  expect(farm.call(hero, 10)).toBe(true)
  run(farm, 20, DAY, hero)
  expect(Math.hypot(farm.cat.x - 6, farm.cat.z - 5)).toBeGreaterThan(2)
  run(farm, 60, DAY, FAR)
  expect(Math.hypot(farm.cat.x - 6, farm.cat.z - 5)).toBeLessThan(0.1)

  farm.keep(null)
  const visited = new Set<string>()
  run(farm, 300, DAY, FAR, () => visited.add(`${Math.round(farm.cat.x)},${Math.round(farm.cat.z)}`))
  expect(visited.size).toBeGreaterThan(2)
})

test('a cat met for the first time on the morning it keeps to its post is found sitting there already', () => {
  const farm = createCat(home(), rng(8))
  farm.keep({ at: spot(6, 5), face: 1 }, true)
  run(farm, 1, DAY)
  expect(farm.cat).toMatchObject({ mode: 'sit', x: 6, z: 5, heading: 1 })
})
