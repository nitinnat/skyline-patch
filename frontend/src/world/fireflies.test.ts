import { describe, expect, test } from 'vitest'
import { FIREFLY, type FireflyHabitat, fireflies, flash, MOST } from './fireflies'
import { sunsetBefore } from './sun'

const MINUTE = 60000
const [LAT, LON] = [40, -90]
const tiles = (count: number, x = 0) => Array.from({ length: count }, (_, i) => ({ x: x + (i % 10), y: 0, z: Math.floor(i / 10) }))
const grass = (count: number): FireflyHabitat => ({ grass: tiles(count), edges: [], meadow: [], lamps: [] })

// An evening `minutes` after the sunset on a day of `month`.
function evening(month: number, minutes: number) {
  const late = new Date(Date.UTC(2026, month - 1, 16, 5))
  const sunset = sunsetBefore(LAT, LON, late, 600)
  if (!sunset) throw new Error('no sunset')
  return { now: new Date(sunset.getTime() + minutes * MINUTE), sunset }
}
const out = (month: number, minutes: number, habitat = grass(100), region: string | null = 'midwest', rain = false) => {
  const { now, sunset } = evening(month, minutes)
  return fireflies(now, sunset, rain, region, habitat).length
}

describe('fireflies', () => {
  test('are out over the grass on a June and a July evening', () => {
    expect(out(6, 45)).toBeGreaterThan(0)
    expect(out(7, 45)).toBeGreaterThan(0)
  })

  test('are none outside their months', () => {
    for (const month of [1, 4, 5, 8, 9, 12]) expect(out(month, 45), `month ${month}`).toBe(0)
  })

  test('are none before 11 minutes after sunset or after their 90 minutes of flashing', () => {
    expect(out(6, 5)).toBe(0)
    expect(out(6, 12)).toBeGreaterThan(0)
    expect(out(6, 100)).toBeGreaterThan(0)
    expect(out(6, 110)).toBe(0)
    expect(fireflies(evening(6, 45).now, null, false, 'midwest', grass(100))).toEqual([])
  })

  test('are none outside their range, west of the Rockies, or where the region is not known', () => {
    for (const region of ['california', 'pacific_northwest', 'mountain_west', 'southwest', null]) expect(out(6, 45, grass(100), region)).toBe(0)
    for (const region of ['northeast', 'southeast', 'midwest', 'great_plains']) expect(out(6, 45, grass(100), region)).toBeGreaterThan(0)
  })

  test('are none in rain', () => {
    expect(out(6, 45, grass(100), 'midwest', true)).toBe(0)
  })

  test('rise in greater numbers over a meadow and along trail edges than over the same ground of lawn', () => {
    const lawn = out(6, 45, grass(60))
    expect(out(6, 45, { grass: [], edges: tiles(60), meadow: [], lamps: [] })).toBeGreaterThan(lawn)
    expect(out(6, 45, { grass: [], edges: [], meadow: tiles(60), lamps: [] })).toBeGreaterThan(out(6, 45, { grass: [], edges: tiles(60), meadow: [], lamps: [] }))
    expect(out(6, 45, grass(0))).toBe(0)
  })

  test('keep out of the pool of light round a lit lamp', () => {
    const dark = grass(60)
    const lit = { ...dark, lamps: [{ x: 4, y: 2, z: 2 }] }
    const { now, sunset } = evening(6, 45)
    const near = fireflies(now, sunset, false, 'midwest', lit)
    expect(near.length).toBeLessThan(out(6, 45, dark))
    for (const spot of near) expect(Math.hypot(spot.x - 4, spot.z - 2)).toBeGreaterThan(FIREFLY.dark.value.lit)
  })

  test('never number more than the farm shows, and are the same draw all evening', () => {
    expect(out(6, 45, grass(1000))).toBe(MOST)
    const { now, sunset } = evening(6, 30)
    const later = new Date(now.getTime() + 20 * MINUTE)
    expect(fireflies(now, sunset, false, 'midwest', grass(80))).toEqual(fireflies(later, sunset, false, 'midwest', grass(80)))
  })

  test('flash a 0.7 second J every five to seven seconds, each on its own phase', () => {
    const lit = (phase: number, from: number, to: number) => {
      let on = 0
      for (let t = from; t < to; t += 0.01) if (flash(t, phase).bright > 0) on += 0.01
      return on
    }
    expect(lit(0, 0, 5)).toBeCloseTo(0.7, 1)
    expect(lit(0, 0, 50)).toBeCloseTo(7, 0)
    expect(lit(0.999, 0, 70)).toBeCloseTo(7, 0)
    expect(flash(0.35, 0).bright).toBeCloseTo(1)
    expect(flash(0.05, 0).climb).toBeLessThan(0)
    expect(flash(0.69, 0).climb).toBeGreaterThan(0.9)
    expect(flash(1, 0).bright).toBe(0)
    expect(flash(5.35, 0).bright).toBeCloseTo(1)
    expect(flash(0.35, 0.5).bright).not.toBeCloseTo(1)
  })

  test('every rule names its source', () => {
    for (const [name, { source }] of Object.entries(FIREFLY)) expect(source, name).toMatch(/^https:\/\//)
  })
})
