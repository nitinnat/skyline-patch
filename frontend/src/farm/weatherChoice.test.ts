import { renderHook } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { previewSeason } from '../world/season'
import { previewed, useWeatherChoice, weatherFor } from './weatherChoice'

afterEach(() => window.localStorage.clear())

test.each(['toString', 'constructor', '__proto__', 'tornado'])('a stored %s is not a sky, so the farm shows live weather', (value) => {
  window.localStorage.setItem('garden.weather-choice', value)

  const { result } = renderHook(() => useWeatherChoice())

  expect(result.current[0]).toBe('live')
  expect(() => weatherFor(result.current[0], undefined)).not.toThrow()
})

test('a stored sky comes back on the next visit', () => {
  window.localStorage.setItem('garden.weather-choice', 'snow')

  const { result } = renderHook(() => useWeatherChoice())

  expect(result.current[0]).toBe('snow')
})

test('a previewed season brings a temperature that fits it, whatever the live reading or chosen sky', () => {
  const windy = weatherFor('windy', undefined)
  const december = windy && { ...windy, temperature_f: 41 }

  expect(previewed(december, previewSeason('?season=summer'))).toEqual({ ...december, temperature_f: 84 })
  expect(previewed(december, previewSeason('?season=winter'))?.temperature_f).toBe(30)
  expect(previewed(december, previewSeason(''))).toBe(december)
  expect(previewed(undefined, 'summer')).toBeUndefined()
})

test('a chosen snowfall is below freezing whatever the live reading, while other skies keep it', () => {
  const clear = weatherFor('clear', undefined)
  const mild = clear && { ...clear, temperature_f: 46 }

  expect(weatherFor('snow', mild)?.temperature_f).toBe(30)
  expect(weatherFor('snow', mild && { ...mild, temperature_f: 12 })?.temperature_f).toBe(12)
  expect(weatherFor('snow', undefined)?.temperature_f).toBe(30)
  expect(weatherFor('rain', mild)?.temperature_f).toBe(46)
})
