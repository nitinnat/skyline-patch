import { expect, test } from 'vitest'
import { demoLandFarm } from '../test/handlers'
import { creature, MEET } from '../world/flock'
import { VISITORS } from '../world/visitors'
import { blockedTiles } from './grid'
import { bookKey, createWatch, RING_S, watchRoute } from './watch'

const ROBIN = VISITORS.findIndex(({ key }) => key === 'american_robin')

const robin = () => {
  const c = creature('bird', 0, 0.3)
  c.visitor = ROBIN
  c.mode = 'ground'
  return c
}

// Steps the watch for `seconds` in short frames, with what it sketched.
const watchFor = (watch: ReturnType<typeof createWatch>, c: ReturnType<typeof robin>, seconds: number) => {
  const steps = []
  for (let t = 0; t < seconds; t += 0.1) steps.push(watch.step(c, 0.1))
  return steps.filter((step) => step !== null)
}

test('a watch sketches only what the visitor does while he sits watching, once it has held still a moment', () => {
  const book = new Set<string>()
  const watch = createWatch(book)
  const c = robin()
  expect(watchFor(watch, c, 3)).toEqual([])

  watch.start(0, c)
  expect(watchFor(watch, c, 3)).toEqual([])
  watch.sit()
  expect(watchFor(watch, c, RING_S - 0.3)).toEqual([])
  expect(watch.ring).toBeGreaterThan(0.5)

  expect(watchFor(watch, c, 0.5)).toEqual([{ kind: 'sketched', key: 'american_robin', act: 'ground' }])
  expect(book).toEqual(new Set([bookKey('american_robin', 'ground')]))
})

test('an act already in the book is not sketched again, and moving off starts the ring over', () => {
  const book = new Set([bookKey('american_robin', 'ground')])
  const watch = createWatch(book)
  const c = robin()
  watch.start(0, c)
  watch.sit()
  expect(watchFor(watch, c, 3)).toEqual([])

  c.mode = 'flying'
  watch.step(c, 0.1)
  expect(watch.ring).toBe(0)
  c.mode = 'perched'
  expect(watchFor(watch, c, 1)).toEqual([])
  expect(watchFor(watch, c, 1)).toEqual([{ kind: 'sketched', key: 'american_robin', act: 'perched' }])
})

test('the visitor leaving, or another taking its place, ends the watch and keeps what was sketched', () => {
  const book = new Set<string>()
  const watch = createWatch(book)
  const c = robin()
  watch.start(0, c)
  watch.sit()
  watchFor(watch, c, 2)

  c.mode = 'leaving'
  expect(watch.step(c, 0.1)).toEqual({ kind: 'gone' })
  expect(watch.state.kind).toBe('idle')
  expect(book.has(bookKey('american_robin', 'ground'))).toBe(true)

  watch.start(0, robin())
  c.mode = 'ground'
  c.visitor = ROBIN + 1
  expect(watch.step(c, 0.1)).toEqual({ kind: 'gone' })
})

test('he walks to the nearest tile he can reach that is close enough to watch from and far enough not to startle it', () => {
  const blocked = blockedTiles(demoLandFarm)
  const from = { x: 42, y: 35 }
  expect(watchRoute(demoLandFarm, blocked, from, { x: 45.5, z: 35.5 })).toEqual([])

  const route = watchRoute(demoLandFarm, blocked, from, { x: 48.5, z: 35.5 })
  const end = route?.at(-1)
  expect(end).toBeDefined()
  if (!end) return
  const off = Math.hypot(end.x + 0.5 - 48.5, end.y + 0.5 - 35.5)
  expect(off).toBeGreaterThanOrEqual(MEET)
  expect(off).toBeLessThanOrEqual(3.5)
  expect(route?.length).toBeLessThanOrEqual(4)
})
