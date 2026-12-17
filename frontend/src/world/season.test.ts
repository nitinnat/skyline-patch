import { expect, test } from 'vitest'
import { farmDay, gardenDay, monthOf, only, seasonLabel, seasonNow, seasonOn } from './season'
import CASES from './seasonCases.json'

const total = (mix: Record<string, number>) => Object.values(mix).reduce((sum, w) => sum + w, 0)

test('mid-season dates map to their season in the northern hemisphere', () => {
  expect(seasonOn('2026-04-15', 40).season).toBe('spring')
  expect(seasonOn('2026-07-15', 40).season).toBe('summer')
  expect(seasonOn('2026-10-15', 40).season).toBe('autumn')
  expect(seasonOn('2026-01-15', 40).season).toBe('winter')
  expect(seasonOn('2026-12-20', 40).season).toBe('winter')
})

test('the southern hemisphere has the opposite season', () => {
  expect(seasonOn('2026-04-15', -34).season).toBe('autumn')
  expect(seasonOn('2026-07-15', -34).season).toBe('winter')
  expect(seasonOn('2026-10-15', -34).season).toBe('spring')
  expect(seasonOn('2026-01-15', -34).season).toBe('summer')
})

test('away from a boundary the season is pure, and progress runs through it', () => {
  const july = seasonOn('2026-07-15', 40)
  expect(july.mix).toEqual({ spring: 0, summer: 1, autumn: 0, winter: 0 })
  expect(july.progress).toBeCloseTo(0.48, 1)
  expect(seasonOn('2026-06-10', 40).progress).toBeLessThan(0.15)
  expect(seasonOn('2026-08-25', 40).progress).toBeGreaterThan(0.9)
})

test('the boundary weeks blend into the neighbouring season', () => {
  const eve = seasonOn('2026-08-31', 40)
  const first = seasonOn('2026-09-01', 40)
  const week = seasonOn('2026-08-27', 40)
  expect(eve.season).toBe('summer')
  expect(first.season).toBe('autumn')
  expect(eve.mix.autumn).toBeGreaterThan(0.4)
  expect(eve.mix.autumn).toBeLessThan(0.5)
  expect(first.mix.summer).toBeCloseTo(eve.mix.autumn, 9)
  expect(week.mix.autumn).toBeGreaterThan(0)
  expect(week.mix.autumn).toBeLessThan(eve.mix.autumn)
  expect(seasonOn('2026-08-20', 40).mix.autumn).toBe(0)
  for (const day of ['2026-08-27', '2026-08-31', '2026-09-01', '2026-09-05', '2026-12-31', '2026-03-01'])
    expect(total(seasonOn(day, 40).mix)).toBeCloseTo(1, 9)
})

test('a fixed date always gives the same answer', () => {
  expect(seasonOn('2026-11-28', 40)).toEqual(seasonOn('2026-11-28', 40))
  expect(seasonNow(40, 'America/Chicago', new Date('2026-07-15T17:00:00Z'), '')).toEqual(seasonOn('2026-07-15', 40))
})

test("the season follows the garden's local date, not the device's", () => {
  expect(gardenDay('America/Chicago', new Date('2026-09-01T03:00:00Z'))).toBe('2026-08-31')
})

test('?season= forces a season in development and ignores anything else', () => {
  const july = new Date('2026-07-15T17:00:00Z')
  expect(seasonNow(40, 'America/Chicago', july, '?season=autumn')).toEqual({
    season: 'autumn',
    progress: 0.5,
    mix: { spring: 0, summer: 0, autumn: 1, winter: 0 },
  })
  expect(seasonNow(40, 'America/Chicago', july, '?season=monsoon').season).toBe('summer')
})

test('the label says how far into the season it is', () => {
  expect(seasonLabel(seasonOn('2026-09-10', 40))).toBe('Early autumn')
  expect(seasonLabel(seasonOn('2026-10-15', 40))).toBe('Mid-autumn')
  expect(seasonLabel(seasonOn('2026-11-25', 40))).toBe('Late autumn')
})

// The same cases as the backend's `tests/fixtures/season_cases.json`, so the shop's shelf and the buy route agree.
test.each(CASES)('$date at latitude $latitude is $season, as the backend says', ({ date, latitude, season }) => {
  expect(seasonOn(date, latitude).season).toBe(season)
})

test('a moment in a season falls in its month as the northern year counts it', () => {
  expect(monthOf({ season: 'spring', progress: 0, mix: only('spring') })).toBe(3)
  expect(monthOf({ season: 'summer', progress: 0.5, mix: only('summer') })).toBe(7)
  expect(monthOf({ season: 'winter', progress: 0.2, mix: only('winter') })).toBe(12)
  expect(monthOf({ season: 'winter', progress: 0.99, mix: only('winter') })).toBe(2)
  expect(monthOf(seasonOn('2026-10-20', 40))).toBe(10)
  expect(monthOf(seasonOn('2026-04-20', -35))).toBe(10)
})

test('the farm lives the garden’s own day, or the middle of a previewed season', () => {
  const noon = new Date('2026-12-16T18:00:00Z')
  expect(farmDay('America/Chicago', noon, '')).toBe('2026-12-16')
  expect(farmDay('America/Chicago', noon, '?season=autumn')).toBe('2026-10-15')
  expect(farmDay('America/Chicago', noon, '?season=spring')).toBe('2026-04-15')
})
