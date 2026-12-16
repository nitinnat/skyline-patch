import { expect, test } from 'vitest'
import { moonAt, moonlight, moonTimes, nextPhase, opposite, phaseName } from './moon'
import { sunPosition } from './sun'

const MINUTE = 60_000

// Greatest eclipse of the total solar eclipses of 2024 April 8 and 2017 August 21, from NASA's eclipse pages
// (eclipse.gsfc.nasa.gov/SEgoogle/SEgoogle2001/SE2024Apr08Tgoogle.html and SE2017Aug21Tgoogle.html): the moon stands
// on the sun.
test.each([
  ['2024-04-08T18:17:16Z', 25.29, -104.14],
  ['2017-08-21T18:25:32Z', 36.97, -87.67],
])('at the greatest eclipse of %s the moon covers the sun', (iso, lat, lon) => {
  const moon = moonAt(lat, lon, new Date(iso))
  const sun = sunPosition(lat, lon, new Date(iso))

  expect(Math.abs(moon.elevation - sun.elevation)).toBeLessThan(0.35)
  expect(Math.abs(moon.azimuth - sun.azimuth) * Math.cos((sun.elevation * Math.PI) / 180)).toBeLessThan(0.35)
  expect(moon.lit).toBeLessThan(0.001)
})

// Phases of the Moon from the US Naval Observatory (aa.usno.navy.mil/data/MoonPhases), in UTC.
const FULL = ['2023-08-31T01:36:00Z', '2024-04-23T23:49:00Z', '2025-03-14T06:55:00Z']
const NEW = ['2024-04-08T18:21:00Z', '2025-01-29T12:36:00Z']

test.each(FULL)('the full moon of %s is wholly lit and comes when the tables say', (iso) => {
  const moon = moonAt(40, -100, new Date(iso))
  expect(moon.lit).toBeGreaterThan(0.995)
  expect(phaseName(moon.phase)).toBe('Full moon')
  const found = nextPhase(0.5, new Date(Date.parse(iso) - 5 * 86_400_000))
  expect(Math.abs(found.getTime() - Date.parse(iso))).toBeLessThan(30 * MINUTE)
})

test.each(NEW)('the new moon of %s is dark and comes when the tables say', (iso) => {
  const moon = moonAt(40, -100, new Date(iso))
  expect(moon.lit).toBeLessThan(0.005)
  expect(phaseName(moon.phase)).toBe('New moon')
  const found = nextPhase(0, new Date(Date.parse(iso) - 20 * 86_400_000))
  expect(Math.abs(found.getTime() - Date.parse(iso))).toBeLessThan(30 * MINUTE)
})

test('the next full moon is the coming one, even moments before it', () => {
  const full = Date.parse(FULL[1])
  expect(nextPhase(0.5, new Date(full - 10 * MINUTE)).getTime()).toBeLessThan(full + 30 * MINUTE)
  expect(nextPhase(0.5, new Date(full + 60 * MINUTE)).getTime()).toBeGreaterThan(full + 28 * 86_400_000)
})

test('the moon waxes from new to full and wanes after, through every named phase in turn', () => {
  const start = Date.parse(NEW[0])
  const days = Array.from({ length: 30 }, (_, day) => moonAt(40, -100, new Date(start + day * 86_400_000)))
  const names = days.map(({ phase }) => phaseName(phase)).filter((name, k, all) => name !== all[k - 1])

  expect(names).toEqual([
    'New moon',
    'Waxing crescent',
    'First quarter',
    'Waxing gibbous',
    'Full moon',
    'Waning gibbous',
    'Last quarter',
    'Waning crescent',
    'New moon',
  ])
  expect(days[7].lit).toBeGreaterThan(0.35)
  expect(days[7].lit).toBeLessThan(0.65)
})

test('moonrise and moonset are found where the moon crosses the horizon, and the full moon rises about sunset', () => {
  const evening = new Date('2024-04-23T18:00:00Z')
  const { rise, set } = moonTimes(40, -100, evening)
  if (!rise || !set) throw new Error('the full moon rises and sets within two days')

  for (const at of [rise, set]) expect(Math.abs(moonAt(40, -100, at).elevation + 0.833)).toBeLessThan(0.1)
  expect(moonAt(40, -100, new Date(rise.getTime() + 30 * MINUTE)).elevation).toBeGreaterThan(0)
  expect(set.getTime()).toBeGreaterThan(rise.getTime())
  const sunset = Array.from({ length: 600 }, (_, k) => new Date(evening.getTime() + k * MINUTE)).find(
    (at) => sunPosition(40, -100, at).elevation < -0.833,
  )
  expect(Math.abs(rise.getTime() - (sunset?.getTime() ?? 0))).toBeLessThan(60 * MINUTE)
})

test('the moon gives no light when it is down or new, and full light when it is full and high', () => {
  expect(moonlight({ elevation: 40, azimuth: 180, lit: 1, phase: 0.5 })).toBe(1)
  expect(moonlight({ elevation: -10, azimuth: 180, lit: 1, phase: 0.5 })).toBe(0)
  expect(moonlight({ elevation: 40, azimuth: 180, lit: 0, phase: 0 })).toBe(0)
  expect(moonlight({ elevation: 40, azimuth: 180, lit: 0.5, phase: 0.25 })).toBe(0.5)
  expect(moonlight(opposite({ azimuth: 10 }))).toBe(1)
})
