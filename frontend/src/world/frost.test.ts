import { expect, test } from 'vitest'
import type { Weather, WeatherNow } from '../api/types'
import { demoWeatherNow } from '../test/handlers'
import { frostFor, groundOf, lies } from './frost'

const now = (condition: WeatherNow['condition'], temperature_f: number | null): WeatherNow => ({ ...demoWeatherNow, condition, temperature_f })
const day = (temp_min_f: number, temp_max_f: number, precip_in = 0): Weather => ({ temp_min_f, temp_max_f, precip_in, wind_gust_mph: 10 })

test('a mild winter day, even a wet one, leaves the ground open', () => {
  expect(groundOf(now('rain', 68), day(55, 70, 0.3))).toBe('mild')
  expect(groundOf(now('clear', 45), day(36, 52))).toBe('mild')
  expect(groundOf(undefined, null)).toBe('mild')
})

test('below freezing now the ground is frozen', () => {
  expect(groundOf(now('clear', 28), day(18, 40))).toBe('freezing')
  expect(groundOf(now('clear', 32), null)).toBe('freezing')
})

test('a frost forecast tonight is told apart from freezing now', () => {
  expect(groundOf(now('clear', 41), day(30, 47))).toBe('frost-tonight')
  expect(groundOf(undefined, day(32, 50))).toBe('frost-tonight')
})

test('falling snow is snowing, and a wet day that never thaws leaves snow lying', () => {
  expect(groundOf(now('snow', 34), day(30, 36, 0.2))).toBe('snowing')
  expect(groundOf(now('cloudy', 27), day(20, 30, 0.4))).toBe('snowed')
  expect(groundOf(now('snow', 25), day(20, 30, 0.4))).toBe('snowed')
  expect(groundOf(now('cloudy', 27), day(20, 30))).toBe('freezing')
})

test('frost lies thin and glinting on frozen ground by day and thick at night, and a forecast shows only as evening comes', () => {
  expect(frostFor('mild', 1)).toEqual([0, 0])
  expect(frostFor('snowing', 1)).toEqual([1, 1])
  expect(frostFor('frost-tonight', 0)).toEqual([0, 0])
  expect(frostFor('frost-tonight', 0.5)).toEqual([0.5, 0.25])
  const [day, glintDay] = frostFor('freezing', 0)
  const [night, glintNight] = frostFor('snowed', 1)
  expect(day).toBeGreaterThan(0)
  expect(day).toBeLessThan(night)
  expect(glintDay).toBeGreaterThan(0)
  expect(glintNight).toBe(1)
})

test('snow that is falling or lying covers the ground, and only the other grounds stay bare', () => {
  expect(lies('snowing')).toBe(true)
  expect(lies('snowed')).toBe(true)
  expect(lies('freezing')).toBe(false)
  expect(lies('mild')).toBe(false)
})
