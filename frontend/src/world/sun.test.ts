import { describe, expect, test } from 'vitest'
import { dayLength, sunPhase, sunPosition, sunsetBefore } from './sun'

const LAT = 40
const LON = -100

describe('sunPhase', () => {
  test('summer solar noon is high in the south', () => {
    const sun = sunPhase(LAT, LON, new Date('2026-06-21T18:42:00Z'))
    expect(sun.elevation).toBeCloseTo(73.4, 0)
    expect(sun.azimuth).toBeGreaterThan(170)
    expect(sun.azimuth).toBeLessThan(190)
    expect(sun.phase).toBe('day')
    expect(sun.day).toBe(1)
  })

  test('winter solar noon is low', () => {
    const sun = sunPhase(LAT, LON, new Date('2026-12-21T18:38:00Z'))
    expect(sun.elevation).toBeCloseTo(26.6, 0)
    expect(sun.phase).toBe('day')
  })

  test('local midnight is night', () => {
    const sun = sunPhase(LAT, LON, new Date('2026-06-21T06:42:00Z'))
    expect(sun.elevation).toBeCloseTo(-26.6, 0)
    expect(sun.phase).toBe('night')
    expect(sun.night).toBe(1)
    expect(sun.day).toBe(0)
  })

  test('equinox sunrise is dusk light from the east', () => {
    const sun = sunPhase(LAT, LON, new Date('2026-03-20T12:47:00Z'))
    expect(Math.abs(sun.elevation)).toBeLessThan(2)
    expect(sun.azimuth).toBeGreaterThan(80)
    expect(sun.azimuth).toBeLessThan(100)
    expect(sun.phase).toBe('dusk')
    expect(sun.dusk).toBeGreaterThan(0.8)
  })

  test('the southern hemisphere has its summer in December', () => {
    const noon = new Date('2026-12-21T12:00:00Z')
    const sun = sunPhase(-35, 0, noon)
    expect(sun.elevation).toBeCloseTo(78.4, 0)
    expect(Math.cos((sun.azimuth * Math.PI) / 180)).toBeGreaterThan(0.98)
  })

  test('the blends always sum to one and change smoothly through a day', () => {
    let last = sunPhase(LAT, LON, new Date('2026-09-10T00:00:00Z'))
    for (let minute = 1; minute <= 24 * 60; minute++) {
      const sun = sunPhase(LAT, LON, new Date(Date.UTC(2026, 8, 10, 0, minute)))
      expect(sun.day + sun.dusk + sun.night).toBeCloseTo(1, 9)
      for (const key of ['day', 'dusk', 'night'] as const) {
        expect(sun[key]).toBeGreaterThanOrEqual(0)
        expect(Math.abs(sun[key] - last[key])).toBeLessThan(0.05)
      }
      last = sun
    }
  })

  test('a day passes through day, dusk and night', () => {
    const phases = new Set(
      Array.from({ length: 96 }, (_, k) => sunPhase(LAT, LON, new Date(Date.UTC(2026, 8, 10, 0, k * 15))).phase),
    )
    expect(phases).toEqual(new Set(['day', 'dusk', 'night']))
  })
})

describe('sunsetBefore', () => {
  test('finds the evening sunset, the sun setting through it', () => {
    const now = new Date('2026-06-22T04:00:00Z')
    const sunset = sunsetBefore(LAT, LON, now)
    if (!sunset) throw new Error('no sunset found')
    expect(now.getTime() - sunset.getTime()).toBeGreaterThan(60 * 60000)
    expect(sunPosition(LAT, LON, new Date(sunset.getTime() - 60000)).elevation).toBeGreaterThan(-0.833)
    expect(sunPosition(LAT, LON, new Date(sunset.getTime() + 60000)).elevation).toBeLessThan(-0.833)
  })

  test('is null by day and long after dark', () => {
    expect(sunsetBefore(LAT, LON, new Date('2026-06-21T18:42:00Z'))).toBeNull()
    expect(sunsetBefore(LAT, LON, new Date('2026-06-22T10:00:00Z'), 60)).toBeNull()
  })
})

test('day length follows the latitude and the season, with 24 hours or none past the polar circles', () => {
  expect(dayLength(40, new Date('2026-06-21T05:00:00Z'))).toBeCloseTo(15.0, 1)
  expect(dayLength(40, new Date('2026-12-21T23:00:00Z'))).toBeCloseTo(9.3, 1)
  expect(dayLength(-40, new Date('2026-12-21T12:00:00Z'))).toBeCloseTo(15.0, 1)
  expect(dayLength(70, new Date('2026-06-21T12:00:00Z'))).toBe(24)
  expect(dayLength(70, new Date('2026-12-21T12:00:00Z'))).toBe(0)
})

describe('sunsetBefore', () => {
  test('finds the evening sunset, the sun setting through it', () => {
    const now = new Date('2026-06-22T04:00:00Z')
    const sunset = sunsetBefore(LAT, LON, now)
    if (!sunset) throw new Error('no sunset found')
    expect(now.getTime() - sunset.getTime()).toBeGreaterThan(60 * 60000)
    expect(sunPosition(LAT, LON, new Date(sunset.getTime() - 60000)).elevation).toBeGreaterThan(-0.833)
    expect(sunPosition(LAT, LON, new Date(sunset.getTime() + 60000)).elevation).toBeLessThan(-0.833)
  })

  test('is null by day and long after dark', () => {
    expect(sunsetBefore(LAT, LON, new Date('2026-06-21T18:42:00Z'))).toBeNull()
    expect(sunsetBefore(LAT, LON, new Date('2026-06-22T10:00:00Z'), 60)).toBeNull()
  })
})
