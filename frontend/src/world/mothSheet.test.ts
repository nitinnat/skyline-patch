import { expect, test } from 'vitest'
import type { NightHour } from '../api/types'
import { catchOf, expected, flying, type Night, nightsOf, sunsetOn, wallHour } from './mothSheet'

const JULY: Night = { date: '2026-07-12', month: 7, season: 'summer', duskF: 74, midnightF: 66, gustMph: 4, moonLit: 0.1 }
const NOVEMBER: Night = { date: '2026-11-20', month: 11, season: 'autumn', duskF: 42, midnightF: 36, gustMph: 6, moonLit: 0.2 }
const keys = (night: Night) => flying(night).map(({ key }) => key)

test('a warm July night has the summer moths out and the four new ones, a cold autumn night only the winter moth', () => {
  expect(keys(JULY)).toEqual([
    'luna_moth',
    'rosy_maple_moth',
    'miller_moth',
    'io_moth',
    'polyphemus_moth',
    'five_spotted_hawk_moth',
    'isabella_tiger_moth',
  ])
  expect(keys(NOVEMBER)).toEqual(['winter_moth'])
  expect(keys({ ...JULY, duskF: 52, midnightF: 44 })).toEqual([])
})

test('each new moth flies only in its sourced months', () => {
  const september = { ...JULY, date: '2026-09-10', month: 9, season: 'autumn' as const }
  expect(keys(september)).toEqual(['miller_moth', 'winter_moth', 'io_moth', 'five_spotted_hawk_moth', 'isabella_tiger_moth'])
  expect(keys({ ...september, month: 10, date: '2026-10-05' })).toEqual(['miller_moth', 'winter_moth', 'five_spotted_hawk_moth'])
  expect(keys({ ...JULY, month: 4, season: 'spring', date: '2026-04-20' })).toEqual(['miller_moth', 'polyphemus_moth', 'isabella_tiger_moth'])
})

test('warmer nights bring more, up to eightfold; a full moon halves the catch and gusts cut it to a quarter at most', () => {
  const at = (warmth: number) => expected({ ...JULY, duskF: warmth, midnightF: warmth, moonLit: 0, gustMph: 0 })
  expect(at(50)).toBeCloseTo(2)
  expect(at(60)).toBeCloseTo(4)
  expect(at(70)).toBeCloseTo(8)
  expect(at(95)).toBeCloseTo(16)
  expect(expected({ ...JULY, moonLit: 1 }) / expected({ ...JULY, moonLit: 0 })).toBeCloseTo(0.5)
  expect(expected({ ...JULY, gustMph: 20 }) / expected({ ...JULY, gustMph: 0 })).toBeCloseTo(0.5)
  expect(expected({ ...JULY, gustMph: 60 }) / expected({ ...JULY, gustMph: 0 })).toBeCloseTo(0.25)
})

const dates = (month: string) => Array.from({ length: 28 }, (_, i) => `2026-${month}-${String(i + 1).padStart(2, '0')}`)
const total = (night: Night) => catchOf(night).reduce((sum, { count }) => sum + count, 0)

test('a night draws the same catch every time, of moths that were flying, and warm dark still nights catch far more', () => {
  expect(catchOf(JULY)).toEqual(catchOf(JULY))
  for (const date of dates('07')) {
    const caught = catchOf({ ...JULY, date })
    expect(caught.every(({ visitor }) => keys(JULY).includes(visitor.key))).toBe(true)
    expect(caught.map(({ count }) => count)).toEqual(caught.map(({ count }) => count).sort((a, b) => b - a))
  }
  const warm = dates('07').reduce((sum, date) => sum + total({ ...JULY, date }), 0)
  const bright = dates('07').reduce((sum, date) => sum + total({ ...JULY, date, duskF: 60, midnightF: 54, moonLit: 1, gustMph: 25 }), 0)
  expect(warm).toBeGreaterThan(4 * bright)
  expect(dates('11').every((date) => catchOf({ ...NOVEMBER, date }).every(({ visitor }) => visitor.key === 'winter_moth'))).toBe(true)
  expect(catchOf({ ...JULY, duskF: 40, midnightF: 38 })).toEqual([])
})

const PLACE = { latitude: 40, longitude: -100, timezone: 'America/Chicago' }

const night = (date: string, next: string, figures: Record<string, [number, number]>): NightHour[] =>
  [...['15', '16', '17', '18', '19', '20', '21', '22', '23'].map((hour) => `${date}T${hour}`), ...['00', '01', '02', '03', '04', '05', '06', '07', '08'].map((hour) => `${next}T${hour}`)].map(
    (key) => {
      const [temp_f, gust_mph] = figures[key] ?? [60, 3]
      return { at: `${key}:00:00`, temp_f, gust_mph }
    },
  )

test('the garden wall clock names the hour, and July sunsets at 40 degrees north come a little after nine there', () => {
  expect(wallHour('America/Chicago', new Date('2026-07-13T02:30:00Z'))).toBe('2026-07-12T21')
  expect(wallHour('America/Chicago', new Date('2026-07-13T05:30:00Z'))).toBe('2026-07-13T00')
  expect(wallHour('America/Chicago', sunsetOn(40, -100, '2026-07-12') ?? new Date(0))).toBe('2026-07-12T21')
  expect(sunsetOn(80, 0, '2026-06-21')).toBeNull()
})

test('each ended night reads its dusk and midnight hours, the strongest gust from dusk to dawn and the moon', () => {
  const hours = [
    ...night('2026-07-10', '2026-07-11', { '2026-07-10T21': [78, 4], '2026-07-11T00': [70, 2], '2026-07-11T02': [62, 18], '2026-07-10T15': [90, 35] }),
    ...night('2026-07-11', '2026-07-12', {}).filter(({ at }) => at !== '2026-07-12T00:00:00'),
    ...night('2026-07-12', '2026-07-13', { '2026-07-12T21': [71, 5], '2026-07-13T00': [64, 5] }),
  ].filter((hour, i, all) => all.findIndex(({ at }) => at === hour.at) === i)

  const nights = nightsOf(hours, PLACE, '2026-07-10', new Date('2026-07-13T12:00:00Z'))

  expect(nights.map(({ date }) => date)).toEqual(['2026-07-12', '2026-07-10'])
  expect(nights[1]).toMatchObject({ month: 7, season: 'summer', duskF: 78, midnightF: 70, gustMph: 18 })
  expect(nights[1].moonLit).toBeGreaterThanOrEqual(0)
  expect(nights[1].moonLit).toBeLessThanOrEqual(1)
  expect(nightsOf(hours, PLACE, '2026-07-10', new Date('2026-07-13T10:00:00Z')).map(({ date }) => date)).toEqual(['2026-07-10'])
})
