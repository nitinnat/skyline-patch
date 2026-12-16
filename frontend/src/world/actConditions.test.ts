import { expect, test } from 'vitest'
import { canAct, type Moment, type Outside, sunClock, TIMED_ACTS, timedFor } from './actConditions'
import { ACTS, type Kind } from './flock'
import { sunPosition } from './sun'
import { type Visitor, VISITORS } from './visitors'

const DAWN: Moment = { month: 4, sinceRise: 0.5, sinceSet: 11 }
const NOON: Moment = { ...DAWN, sinceRise: 6 }
const EVENING: Moment = { ...DAWN, sinceRise: 15, sinceSet: 2 }
const MILD: Outside = { temperatureF: 64, wet: false, dryDays: 1 }

test('every timed act names real visitors that do it, its condition, when to look, and a source', () => {
  for (const { act, visitors, condition, hint, label, caption, source } of TIMED_ACTS) {
    expect(source).toMatch(/^https:\/\//)
    expect([condition, hint, label, caption].every(Boolean)).toBe(true)
    for (const key of visitors) {
      const visitor = VISITORS.find((one): one is Visitor & { body: Kind } => one.key === key && one.body !== 'bat')
      expect(visitor, key).toBeDefined()
      const body = visitor?.body ?? 'bird'
      expect(body !== 'beetle' && ACTS[body].some(({ name }) => name === act), `${key} ${act}`).toBe(true)
    }
  }
})

test('songbirds sing their dawn song only in the first hour after sunrise in spring', () => {
  expect(canAct('american_robin', 'sing', DAWN, MILD)).toBe(true)
  expect(canAct('american_robin', 'sing', NOON, MILD)).toBe(false)
  expect(canAct('american_robin', 'sing', EVENING, MILD)).toBe(false)
  expect(canAct('american_robin', 'sing', { ...DAWN, month: 8 }, MILD)).toBe(false)
  expect(canAct('blue_jay', 'sing', DAWN, MILD)).toBe(false)
})

test('a monarch basks in daylight without rain below the temperature its flight muscles need', () => {
  expect(canAct('monarch', 'bask', NOON, { ...MILD, temperatureF: 52 })).toBe(true)
  expect(canAct('monarch', 'bask', NOON, MILD)).toBe(false)
  expect(canAct('monarch', 'bask', NOON, { ...MILD, temperatureF: 52, wet: true })).toBe(false)
  expect(canAct('monarch', 'bask', EVENING, { ...MILD, temperatureF: 52 })).toBe(false)
  expect(canAct('monarch', 'bask', NOON, { ...MILD, temperatureF: null })).toBe(false)
  expect(canAct('red_admiral', 'bask', NOON, MILD)).toBe(true)
})

test('a wren dust-bathes only after days without rain, and no other bird does', () => {
  expect(canAct('house_wren', 'dust', NOON, { ...MILD, dryDays: 3 })).toBe(true)
  expect(canAct('house_wren', 'dust', NOON, MILD)).toBe(false)
  expect(canAct('house_wren', 'dust', NOON, { ...MILD, dryDays: null })).toBe(false)
  expect(canAct('house_wren', 'dust', NOON, { ...MILD, dryDays: 3, wet: true })).toBe(false)
  expect(canAct('american_robin', 'dust', NOON, { ...MILD, dryDays: 3 })).toBe(false)
})

test('a toad calls on warm, wet evenings in its breeding months, and a frog keeps no such hours', () => {
  const night = { ...EVENING, month: 5 }
  expect(canAct('american_toad', 'croak', night, { ...MILD, wet: true })).toBe(true)
  expect(canAct('american_toad', 'croak', night, { ...MILD, dryDays: 0 })).toBe(true)
  expect(canAct('american_toad', 'croak', night, MILD)).toBe(false)
  expect(canAct('american_toad', 'croak', night, { temperatureF: 45, wet: true, dryDays: 0 })).toBe(false)
  expect(canAct('american_toad', 'croak', { ...NOON, month: 5 }, { ...MILD, wet: true })).toBe(false)
  expect(canAct('american_toad', 'croak', { ...night, month: 9 }, { ...MILD, wet: true })).toBe(false)
  expect(canAct('green_frog', 'croak', NOON, MILD)).toBe(true)
})

test('a chickadee caches food on autumn days only', () => {
  expect(canAct('black_capped_chickadee', 'cache', { ...NOON, month: 10 }, MILD)).toBe(true)
  expect(canAct('black_capped_chickadee', 'cache', { ...EVENING, month: 10 }, MILD)).toBe(false)
  expect(canAct('black_capped_chickadee', 'cache', NOON, MILD)).toBe(false)
  expect(canAct('northern_cardinal', 'cache', { ...NOON, month: 10 }, MILD)).toBe(false)
})

test('acts that keep no hour are free to everyone', () => {
  expect(canAct('northern_cardinal', 'preen', EVENING, { temperatureF: null, wet: true, dryDays: null })).toBe(true)
})

test('a visitor lists the timed acts it does, each with when to look', () => {
  expect(timedFor('american_robin').map(({ act, hint }) => [act, hint])).toEqual([['sing', 'Early mornings in spring']])
  expect(timedFor('honeybee')).toEqual([])
})

test('the sun clock counts the hours since the sun last crossed the horizon each way', () => {
  const morning = new Date('2026-06-15T15:00:00Z')
  const day = sunClock(40, -100, morning)
  expect(day.sinceRise).toBeLessThan(day.sinceSet)
  expect(day.sinceRise).toBeGreaterThan(1)
  expect(day.sinceRise).toBeLessThan(5)
  const rose = new Date(morning.getTime() - day.sinceRise * 3600000)
  expect(sunPosition(40, -100, rose).elevation).toBeCloseTo(-0.833, 1)
  expect(day.sinceSet - day.sinceRise).toBeGreaterThan(8)

  const night = sunClock(40, -100, new Date('2026-06-15T06:00:00Z'))
  expect(night.sinceSet).toBeLessThan(night.sinceRise)
  expect(sunClock(80, 0, new Date('2026-06-21T12:00:00Z'))).toEqual({ sinceRise: Infinity, sinceSet: Infinity })
})
