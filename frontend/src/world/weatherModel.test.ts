import { describe, expect, test } from 'vitest'
import { approach, busy, CLEAR, type Condition, lookFor, settled, windVector } from './weatherModel'

describe('lookFor', () => {
  test('unknown is a calm clear day whatever else is sent', () => {
    expect(lookFor({ condition: 'unknown', cloud_cover: 100, wind_mph: 40, precipitation_in: 1 })).toEqual(CLEAR)
    expect(lookFor({ condition: 'clear' })).toEqual(CLEAR)
  })

  test('each condition shows its own effect', () => {
    const look = (condition: Condition) => lookFor({ condition })
    expect(look('drizzle').rain).toBeLessThan(look('rain').rain)
    expect(look('rain').rain).toBeLessThan(look('heavy_rain').rain)
    expect(look('rain').wet).toBe(1)
    expect(look('snow')).toMatchObject({ rain: 0, wet: 0 })
    expect(look('snow').snow).toBeGreaterThan(0.5)
    expect(look('fog').fog).toBe(1)
    expect(look('storm')).toMatchObject({ rain: 1, storm: 1, cloud: 1 })
    expect(look('cloudy').cloud).toBeGreaterThan(look('partly_cloudy').cloud)
    for (const quiet of ['clear', 'partly_cloudy', 'cloudy', 'fog'] as const) expect(busy(look(quiet))).toBe(false)
    for (const loud of ['drizzle', 'rain', 'heavy_rain', 'snow', 'storm'] as const) expect(busy(look(loud))).toBe(true)
  })

  test('cloud cover darkens a clear sky but never lightens a cloudy one', () => {
    expect(lookFor({ condition: 'clear', cloud_cover: 50 }).cloud).toBeCloseTo(0.425)
    expect(lookFor({ condition: 'cloudy', cloud_cover: 10 }).cloud).toBe(0.8)
  })

  test('measured precipitation sets how hard it rains, and with none measured the condition sets it', () => {
    expect(lookFor({ condition: 'rain', precipitation_in: 0 }).rain).toBe(0.6)
    expect(lookFor({ condition: 'storm', precipitation_in: null }).rain).toBe(1)
    expect(lookFor({ condition: 'rain', precipitation_in: 0.01 }).rain).toBeCloseTo(0.42)
    expect(lookFor({ condition: 'rain', precipitation_in: 0.5 }).rain).toBe(1)
    expect(lookFor({ condition: 'snow', precipitation_in: 0.5 }).rain).toBe(0)
  })

  test('wind comes through, with a gentle default', () => {
    expect(lookFor({ condition: 'rain', wind_mph: 22, wind_direction_deg: 270 })).toMatchObject({ wind: 22, windFrom: 270 })
    expect(lookFor({ condition: 'rain' }).wind).toBe(5)
  })
})

describe('transitions', () => {
  const rain = lookFor({ condition: 'rain', wind_direction_deg: 350 })

  test('a change eases in over a few seconds instead of jumping', () => {
    let look = CLEAR
    look = approach(look, rain, 0.5)
    expect(look.rain).toBeGreaterThan(0)
    expect(look.rain).toBeLessThan(rain.rain * 0.5)
    for (let t = 0; t < 6; t += 1 / 30) look = approach(look, rain, 1 / 30)
    expect(settled(look, rain)).toBe(true)
  })

  test('the wind turns the short way round', () => {
    let look = approach({ ...CLEAR, windFrom: 10 }, { ...CLEAR, windFrom: 350 }, 0.2)
    expect(look.windFrom).toBeLessThan(10)
    for (let t = 0; t < 6; t += 0.1) look = approach(look, { ...CLEAR, windFrom: 350 }, 0.1)
    expect(look.windFrom).toBeCloseTo(350, 0)
  })

  test('every sky settles into the next within the transition, leaving no old rain, snow or puddles', () => {
    const skies: Condition[] = ['clear', 'partly_cloudy', 'cloudy', 'fog', 'drizzle', 'rain', 'heavy_rain', 'snow', 'storm', 'unknown']
    for (const from of skies)
      for (const to of skies) {
        const target = lookFor({ condition: to, wind_direction_deg: 90 })
        let look = lookFor({ condition: from, wind_direction_deg: 270 })
        for (let t = 0; t < 6; t += 1 / 30) look = approach(look, target, 1 / 30)
        expect(settled(look, target), `${from} to ${to}`).toBe(true)
      }
  })

  test('wind blows away from where it comes from', () => {
    const fromNorth = windVector({ ...CLEAR, wind: 10, windFrom: 0 })
    expect(fromNorth.z).toBeGreaterThan(14)
    expect(Math.abs(fromNorth.x)).toBeLessThan(1e-9)
    expect(windVector({ ...CLEAR, wind: 10, windFrom: 270 }).x).toBeGreaterThan(14)
  })
})
