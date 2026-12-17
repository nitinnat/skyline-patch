import { expect, test } from 'vitest'
import { createMeetings } from './behaviour'
import { ACTS, census, chilly, type Creature, createFlock, FLEE, type Habitat, type Heard, MEET, REST, type Sky, type Spot, STAY, type WildAct } from './flock'
import { hostsOf } from './hosts'
import { rng } from './plants/kit'
import { migrates } from './migration'
import { VISITORS } from './visitors'

const grid = (y: number, from: number, to: number, step: number) =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step).flatMap((x) =>
    Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, k) => ({ x, y, z: from + k * step })),
  )

const habitat: Habitat = {
  flowers: grid(0.35, 0, 12, 1.5),
  blooms: grid(0.35, 0, 12, 6),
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
  baths: [],
  ponds: [],
  arches: [],
  hosts: new Map(),
  nests: [],
  hotels: [],
  logs: [],
  feeders: [],
  banks: [],
}
const bath = [0, 2.1, 4.2].map((a) => ({ x: 6 + Math.cos(a) * 0.34, y: 0.78, z: 6 + Math.sin(a) * 0.34 }))

const DAY: Sky = { dark: 0, wet: 0, gust: 1, cold: false, season: 'summer', month: 7 }
const NIGHT: Sky = { ...DAY, dark: 1 }
const RAIN: Sky = { ...DAY, dark: 0.1, wet: 0.6 }
const FAR: Spot = { x: 100, y: 0, z: 100 }

function world(seed = 7, home = habitat, sees?: (c: Creature) => boolean) {
  const meetings = createMeetings()
  const flock = createFlock(home, rng(seed), meetings)
  const heard: Heard = { flutter: false, hum: false, met: null, laid: null }
  let flutters = 0
  const met: string[] = []
  const run = (seconds: number, sky: Sky, hero: Spot = FAR) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      flock.step(1 / 30, sky, hero, heard, sees)
      if (heard.flutter) flutters++
      if (heard.met) met.push(VISITORS[heard.met.visitor].key)
    }
  }
  const out = (kind: string) => flock.all.filter((c) => c.kind === kind && c.mode !== 'away' && c.mode !== 'leaving')
  return { flock, run, out, met, meetings, flutters: () => flutters }
}

test('the census follows the light and the weather', () => {
  expect(census(habitat, DAY)).toEqual({ butterfly: 4, bee: 3, bird: 2, moth: 0, mammal: 1, amphibian: 0 })
  expect(census({ ...habitat, baths: bath }, DAY)).toEqual({ butterfly: 4, bee: 3, bird: 3, moth: 0, mammal: 1, amphibian: 0 })
  expect(census(habitat, RAIN)).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 0, mammal: 0, amphibian: 0 })
  expect(census(habitat, { ...RAIN, wet: 0.7 })).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 0, mammal: 0, amphibian: 0 })
  expect(census(habitat, NIGHT)).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 4, mammal: 1, amphibian: 1 })
  expect(census(habitat, { ...NIGHT, wet: 1 })).toEqual({ butterfly: 0, bee: 0, bird: 0, moth: 0, mammal: 0, amphibian: 1 })
  expect(census(habitat, { ...DAY, cold: true })).toEqual({ butterfly: 0, bee: 0, bird: 2, moth: 0, mammal: 1, amphibian: 0 })
  expect(census(habitat, { ...NIGHT, cold: true })).toEqual({ butterfly: 0, bee: 0, bird: 1, moth: 0, mammal: 1, amphibian: 0 })
  expect(census(habitat, { ...NIGHT, cold: true, season: 'winter' })).toEqual({
    butterfly: 0,
    bee: 0,
    bird: 1,
    moth: 4,
    mammal: 1,
    amphibian: 0,
  })
  expect(census({ ...habitat, flowers: [], blooms: [], lamps: [] }, DAY)).toEqual({ butterfly: 0, bee: 0, bird: 2, moth: 0, mammal: 1, amphibian: 0 })
  expect(census({ ...habitat, blooms: [] }, DAY)).toEqual({ butterfly: 2, bee: 1, bird: 2, moth: 0, mammal: 1, amphibian: 0 })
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
  expect(a.out('bird')).toHaveLength(2)
  expect(a.out('bird').every(({ mode }) => mode === 'ground' || mode === 'perched')).toBe(true)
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
  expect(out('bird')).toHaveLength(2)
})

test('night sends the day creatures home, an owl comes out and moths circle the lamps', () => {
  const { flock, run, out } = world()
  run(8, DAY)
  run(12, NIGHT)
  expect(out('butterfly')).toHaveLength(0)
  expect(out('bee')).toHaveLength(0)
  expect(out('bird').map((c) => VISITORS[c.visitor].night)).toEqual([true])
  const moths = out('moth')
  expect(moths).toHaveLength(4)
  for (const moth of moths)
    expect(Math.min(...habitat.lamps.map((lamp) => Math.hypot(lamp.x - moth.x, lamp.y - moth.y, lamp.z - moth.z)))).toBeLessThan(0.6)
  expect(flock.all.filter((c) => c.mode === 'away').every((c) => c.shown === 0)).toBe(true)
})

test('birds flushed together land on different perches', () => {
  const { flock, run } = world(11)
  run(8, DAY)
  const birds = flock.all.filter((c) => c.kind === 'bird' && c.mode === 'ground')
  const hero = { x: birds[0].x, y: 0, z: birds[0].z }
  for (const bird of birds) Object.assign(bird, { x: hero.x + 0.5, z: hero.z, mode: 'ground', hop: 1, wait: 5 })
  run(REST.min - 1, DAY, hero)
  expect(birds.map(({ mode }) => mode)).toEqual(['perched', 'perched'])
  expect(new Set(birds.map(({ x, z }) => `${x.toFixed(1)},${z.toFixed(1)}`)).size).toBe(2)
})

test('with nobody about, birds hop up onto the fence posts now and then and come back down', () => {
  const { flock, run, flutters } = world(1)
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

test('each creature arrives as a visitor of its body that the season and the farm allow', () => {
  const { flock, run } = world(5, { ...habitat, blooms: [] })
  run(8, { ...DAY, season: 'spring' })
  for (const c of flock.all.filter(({ mode }) => mode !== 'away')) {
    const visitor = VISITORS[c.visitor]
    expect(visitor.body).toBe(c.kind)
    expect(visitor.seasons).toContain('spring')
    expect([null, 'cover']).toContain(visitor.lure)
  }
})

test('a bird bath brings birds that bathe on its rim', () => {
  const { flock, run } = world(9, { ...habitat, baths: bath })
  let bathing = 0
  for (let t = 0; t < 400; t++) {
    run(1, DAY)
    for (const c of flock.all)
      if (c.kind === 'bird' && c.mode === 'perched' && VISITORS[c.visitor].lure === 'bath') {
        expect(Math.min(...bath.map((rim) => Math.hypot(rim.x - c.x, rim.z - c.z)))).toBeLessThan(0.05)
        bathing++
      }
  }
  expect(bathing).toBeGreaterThan(10)
})

test('the birds at the bath take turns to splash, one at a time', () => {
  const { flock, run, meetings } = world(9, { ...habitat, baths: bath })
  const bathers = new Set<Creature>()
  for (let t = 0; t < 600; t += 1 / 30) {
    run(1 / 30, DAY)
    const splashing = flock.all.filter((c) => c.kind === 'bird' && c.habit.act === 'bathe')
    expect(splashing.length).toBeLessThanOrEqual(1)
    for (const c of splashing) {
      bathers.add(c)
      expect(meetings.of(c)?.kind).toBe('bath')
    }
  }
  expect(bathers.size).toBeGreaterThan(1)
})

test('every kind takes up its own habits now and then, and only its plainest out of view', () => {
  const night = { ...habitat, lamps: habitat.lamps, banks: habitat.ground }
  const acts = (sees?: (c: Creature) => boolean) => {
    const { flock, run } = world(4, night, sees)
    const done = new Map<string, Set<WildAct>>()
    for (const [sky, seconds] of [[DAY, 900], [NIGHT, 300]] as const)
      for (let t = 0; t < seconds; t += 1 / 30) {
        run(1 / 30, sky)
        for (const c of flock.all) if (c.mode !== 'away') done.set(c.kind, (done.get(c.kind) ?? new Set()).add(c.habit.act))
      }
    return done
  }
  const seen = acts()
  for (const kind of ['bird', 'butterfly', 'bee', 'moth', 'mammal', 'amphibian'] as const) {
    const own = ACTS[kind].map(({ name }) => name)
    expect([...(seen.get(kind) ?? [])].every((act) => own.includes(act))).toBe(true)
    expect(seen.get(kind)?.size, kind).toBeGreaterThan(2)
  }
  for (const done of acts(() => false).values()) expect([...done]).toEqual(['still'])
})

test('a frog calling swells its throat and lets it down between calls', () => {
  const { flock, run } = world(7, { ...habitat, banks: habitat.ground })
  let fullest = 0
  let emptiest = 1
  for (let t = 0; t < 300; t += 1 / 30) {
    run(1 / 30, DAY)
    for (const c of flock.all)
      if (c.kind === 'amphibian' && c.habit.act === 'croak' && c.mode === 'ground') {
        fullest = Math.max(fullest, c.throat)
        emptiest = Math.min(emptiest, c.throat)
      }
  }
  expect(fullest).toBeGreaterThan(0.9)
  expect(emptiest).toBeLessThan(0.1)
})

test('in their nesting months cavity nesters and their fledglings come to perch on the nest box, and no other bird does', () => {
  const nest = [
    { x: 6, y: 1.19, z: 6.15 },
    { x: 6, y: 1.37, z: 6 },
  ]
  const { flock, run } = world(9, { ...habitat, nests: nest })
  const at = new Map<string, number>()
  for (let t = 0; t < 600; t++) {
    run(1, DAY)
    for (const c of flock.all)
      if (c.kind === 'bird' && c.mode === 'perched' && nest.some((spot) => Math.hypot(spot.x - c.x, spot.z - c.z) < 0.05)) {
        const { key } = VISITORS[c.visitor]
        at.set(key, (at.get(key) ?? 0) + 1)
      }
  }
  expect([...at.keys()].every((key) => /chickadee|bluebird|wren/.test(key))).toBe(true)
  expect([...at.values()].reduce((sum, n) => sum + n, 0)).toBeGreaterThan(10)
})

test('visitors move on after a while and others take their place', () => {
  const { flock, run } = world(4)
  const seen = new Set<number>()
  for (let t = 0; t < 900; t += 5) {
    run(5, DAY)
    for (const c of flock.all) if (c.mode !== 'away') seen.add(c.visitor)
  }
  expect(seen.size).toBeGreaterThan(8)
  run(STAY.max + 15, DAY)
  expect(flock.all.filter(({ mode }) => mode !== 'away').length).toBeGreaterThan(5)
})

test('the visitors out that are not yet in the guide are told once each, and none before the guide is read', () => {
  const { flock, run, out } = world(3)
  run(8, DAY)
  expect(flock.strangers()).toEqual([])
  flock.know([])
  const keys = [...new Set(flock.all.filter((c) => c.mode !== 'away' && c.mode !== 'leaving').map((c) => VISITORS[c.visitor].key))]
  expect(flock.strangers().sort()).toEqual(keys.sort())
  flock.know(out('bird').map((c) => VISITORS[c.visitor].key))
  expect(flock.strangers().some((key) => VISITORS.find((visitor) => visitor.key === key)?.body === 'bird')).toBe(false)
})

test('walking up to a visitor not yet in the guide meets it once; known visitors and an unread guide meet no one', () => {
  const { flock, run, met } = world(3)
  run(8, DAY)
  const bird = flock.all.find((c) => c.kind === 'bird' && c.mode === 'ground')
  if (!bird) throw new Error('no bird on the ground')
  const near = { x: bird.x + MEET - 0.1, y: 0, z: bird.z }
  run(1 / 30, DAY, near)
  expect(met).toEqual([])

  flock.know(VISITORS.filter((visitor) => visitor !== VISITORS[bird.visitor]).map(({ key }) => key))
  run(1 / 30, DAY, { x: bird.x + MEET + 0.2, y: 0, z: bird.z })
  expect(met).toEqual([])
  run(1 / 30, DAY, { x: bird.x + MEET - 0.1, y: 0, z: bird.z })
  expect(met).toEqual([VISITORS[bird.visitor].key])
  run(5, DAY, { x: bird.x, y: 0, z: bird.z })
  expect(met).toHaveLength(1)
  expect(flock.meet(bird)).toBe(false)
})

test('a butterfly drawn by a host flies to that pot, lays there a while and leaves; the gardener coming close cuts it short', () => {
  const pot = { x: 30, y: 0.6, z: 30 }
  const home: Habitat = {
    ...habitat,
    blooms: [],
    flowers: [],
    hosts: hostsOf([{ id: 1, name: 'Kale', scientific_name: 'Brassica oleracea var. sabellica', stage: 'growing', at: pot }]),
  }
  const { flock } = world(5, home)
  const heard: Heard = { flutter: false, hum: false, met: null, laid: null }
  let laid: Creature | null = null
  for (let t = 0; t < 30 && !laid; t += 1 / 30) {
    flock.step(1 / 30, DAY, FAR, heard)
    laid = heard.laid
  }
  if (!laid) throw new Error('nobody laid')
  const white = laid
  expect(VISITORS[white.visitor].key).toBe('cabbage_white')
  expect(white.host?.plant).toBe('Kale')
  expect(white.mode).toBe('laying')
  expect(Math.hypot(white.x - pot.x, white.z - pot.z)).toBeLessThan(0.01)
  for (let t = 0; t < 4; t += 1 / 30) flock.step(1 / 30, DAY, FAR, heard)
  expect(white.mode).toBe('laying')
  flock.step(1 / 30, DAY, { x: pot.x + 0.5, y: 0, z: pot.z }, heard)
  expect(white.mode).toBe('leaving')
  for (let t = 0; t < 12; t += 1 / 30) flock.step(1 / 30, DAY, FAR, heard)
  expect(flock.all.filter((c) => c.kind === 'bee' || c.kind === 'bird').every(({ host }) => host === null)).toBe(true)
})

test('a monarch drawn by milkweed in the sown meadow settles there to lay, as on a pot', () => {
  const at = { x: 30, y: 0.4, z: 30 }
  const { flock } = world(5, { ...habitat, blooms: [], flowers: [], hosts: hostsOf([], [{ latin: 'Asclepias syriaca', plant: 'Meadow (North field)', at }]) })
  const heard: Heard = { flutter: false, hum: false, met: null, laid: null }
  let laid: Creature | null = null
  for (let t = 0; t < 30 && !laid; t += 1 / 30) {
    flock.step(1 / 30, DAY, FAR, heard)
    laid = heard.laid
  }
  if (!laid) throw new Error('nobody laid')
  expect(VISITORS[laid.visitor].key).toBe('monarch')
  expect(laid.host).toEqual({ ...at, plant: 'Meadow (North field)', plantId: null })
  expect(laid.mode).toBe('laying')
})

test('without a host in leaf no butterfly lays', () => {
  const home: Habitat = {
    ...habitat,
    hosts: hostsOf([{ id: 1, name: 'Kale', scientific_name: 'Brassica oleracea var. sabellica', stage: 'dormant', at: { x: 3, y: 0.6, z: 3 } }]),
  }
  const { flock, run } = world(5, home)
  run(30, DAY)
  expect(flock.all.every(({ host }) => host === null)).toBe(true)
})

test('a raised butterfly comes out on the plant it grew up on and flies off to the flowers', () => {
  const pot = { x: 30, y: 0.9, z: 30 }
  const milkweed = hostsOf([{ id: 1, name: 'Swamp milkweed', scientific_name: 'Asclepias incarnata', stage: 'growing', at: pot }])
  const { flock } = world(3, { ...habitat, hosts: milkweed })
  flock.emerge('monarch', pot)
  const heard: Heard = { flutter: false, hum: false, met: null, laid: null }
  let monarch: Creature | undefined
  for (let t = 0; t < 30 && !monarch; t += 1 / 30) {
    flock.step(1 / 30, DAY, FAR, heard)
    monarch = flock.all.find((c) => c.mode === 'flying' && VISITORS[c.visitor].key === 'monarch' && c.from.x === pot.x)
  }
  if (!monarch) throw new Error('no monarch came out')
  expect(monarch.from).toEqual(pot)
  expect(habitat.flowers.some(({ x, z }) => x === monarch.to.x && z === monarch.to.z)).toBe(true)
  expect(flock.all.filter((c) => c.from.x === pot.x && c.from.z === pot.z && c.mode !== 'away')).toHaveLength(1)
})

test('a squirrel or chipmunk bounds in by day, sits and nibbles, and makes for the trees when the gardener comes close', () => {
  const { run, out } = world()
  run(10, DAY)
  const [squirrel] = out('mammal')
  expect(['gray_squirrel', 'eastern_chipmunk']).toContain(VISITORS[squirrel.visitor].key)
  for (let t = 0; t < 10 && squirrel.mode !== 'ground'; t += 1 / 30) run(1 / 30, DAY)
  expect(squirrel.mode).toBe('ground')
  expect(squirrel.y).toBeCloseTo(0)
  Object.assign(squirrel, { x: 1, z: 3, wait: 60 })
  const hero = { x: squirrel.x + FLEE.ground - 0.2, y: 0, z: squirrel.z }
  run(1 / 30, DAY, hero)
  expect(squirrel.mode).toBe('running')
  expect(habitat.shelter.some((spot) => Math.hypot(spot.x - squirrel.to.x, spot.z - squirrel.to.z) < 0.5)).toBe(true)
  let highest = 0
  for (let t = 0; t < 6 && squirrel.mode === 'running'; t += 1 / 30) {
    run(1 / 30, DAY, hero)
    highest = Math.max(highest, squirrel.y)
  }
  expect(highest).toBeGreaterThan(0.05)
  expect(squirrel.mode).toBe('ground')
  expect(Math.hypot(squirrel.x - hero.x, squirrel.z - hero.z)).toBeGreaterThan(FLEE.ground)
})

test('a green frog sits at the water by day and hops off out of sight when the gardener comes near', () => {
  const banks = [0, 1, 2, 3].map((i) => ({ x: 4 + Math.cos(i * 1.6) * 0.95, y: 0.03, z: 4 - Math.sin(i * 1.6) * 0.95 }))
  const { flock, run, out } = world(7, { ...habitat, banks })
  run(10, DAY)
  const frogs = out('amphibian')
  expect(frogs).toHaveLength(2)
  for (const frog of frogs) {
    expect(VISITORS[frog.visitor].key).toBe('green_frog')
    expect(banks.some((spot) => Math.hypot(spot.x - frog.x, spot.z - frog.z) < 0.5)).toBe(true)
  }
  const [frog] = frogs
  const hero = { x: frog.x + 1, y: 0, z: frog.z }
  run(1 / 30, DAY, hero)
  expect(frog.mode).toBe('leaving')
  run(4, DAY, hero)
  expect(frog.mode === 'away' || frog.shown < 1).toBe(true)
  expect(flock.all.filter((c) => c.kind === 'amphibian' && c.mode === 'away').length).toBeGreaterThan(0)
})

test('the toad comes out after dark and keeps out in the rain; the day animals go home at night', () => {
  const { run, out } = world()
  run(10, DAY)
  expect(out('amphibian')).toHaveLength(0)
  run(12, { ...NIGHT, wet: 0.6 })
  expect(out('amphibian').map((c) => VISITORS[c.visitor].key)).toEqual(['american_toad'])
  expect(out('mammal')).toHaveLength(0)
  run(12, NIGHT)
  expect(out('mammal').map((c) => VISITORS[c.visitor].key)).toEqual(['eastern_cottontail'])
})

test('birds sing only when the real hour and season hold, and then from a perch', () => {
  const sung = (sinceRise: number) => {
    const { flock, run } = world(3)
    Object.assign(flock.moment, { sinceRise, sinceSet: 12 })
    const singers = new Set<string>()
    for (let t = 0; t < 600; t++) {
      run(1, { ...DAY, season: 'spring', month: 4 })
      for (const c of flock.all) if (c.habit.act === 'sing') singers.add(`${VISITORS[c.visitor].key} ${c.mode}`)
    }
    return [...singers]
  }
  const dawn = sung(0.5)
  expect(dawn.length).toBeGreaterThan(0)
  expect(dawn.every((one) => one.endsWith('perched'))).toBe(true)
  expect(sung(5)).toEqual([])
})

const SPRING_WAVE: Sky = { ...DAY, season: 'spring', month: 4 }
const passingNow = (key: string, strength = 1.5): Sky => ({ ...SPRING_WAVE, waves: { [key]: strength } })

// Steps a flock a frame at a time for `seconds`, telling `look` every creature out at every frame.
function watch(flock: ReturnType<typeof createFlock>, seconds: number, sky: Sky, look: (c: Creature) => void) {
  const heard: Heard = { flutter: false, hum: false, met: null, laid: null }
  for (let t = 0; t < seconds; t += 1 / 30) {
    flock.step(1 / 30, sky, FAR, heard)
    for (const c of flock.all) if (c.mode !== 'away') look(c)
  }
}

test('a hummingbird in its wave hovers at a flower in bloom, just above it, and never lands', () => {
  const flock = createFlock(habitat, rng(3))
  let hovered = 0
  watch(flock, 1500, passingNow('ruby_throated_hummingbird'), (c) => {
    if (VISITORS[c.visitor].key !== 'ruby_throated_hummingbird') return
    expect(['flying', 'hover', 'leaving']).toContain(c.mode)
    if (c.mode !== 'hover') return
    hovered++
    const bloom = habitat.blooms.find((spot) => Math.hypot(spot.x - c.x, spot.z - c.z) < 0.15)
    expect(bloom).toBeDefined()
    expect(c.y - (bloom?.y ?? 0)).toBeGreaterThan(0.08)
  })
  expect(hovered).toBeGreaterThan(0)
})

test('waxwings perch at the pots whose fruit they eat, and keep to the posts without them', () => {
  const juniper = hostsOf([{ id: 4, name: 'Eastern red cedar', scientific_name: 'Juniperus virginiana', stage: 'growing', at: { x: 3, y: 0.7, z: 9 } }])
  const tops = new Set<string>()
  watch(createFlock({ ...habitat, hosts: juniper }, rng(4)), 1500, passingNow('cedar_waxwing'), (c) => {
    if (VISITORS[c.visitor].key === 'cedar_waxwing' && c.mode === 'perched') tops.add(`${c.x.toFixed(2)},${c.z.toFixed(2)}`)
  })
  expect([...tops]).toEqual(['3.00,9.00'])
  let posted = 0
  watch(createFlock(habitat, rng(4)), 1500, passingNow('cedar_waxwing'), (c) => {
    if (VISITORS[c.visitor].key !== 'cedar_waxwing') return
    expect(c.mode).not.toBe('ground')
    if (c.mode === 'perched') posted++
  })
  expect(posted).toBeGreaterThan(0)
})

test('geese in their wave only fly over, and no migrant lands outside its wave', () => {
  const geese: Sky = { ...SPRING_WAVE, waves: { canada_goose: 1.5 } }
  watch(createFlock(habitat, rng(5)), 200, geese, (c) => expect(VISITORS[c.visitor].key).not.toBe('canada_goose'))
  watch(createFlock(habitat, rng(5)), 200, SPRING_WAVE, (c) => expect(migrates(VISITORS[c.visitor].key)).toBe(false))
})
