import { renderHook } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { useWeatherChoice, weatherFor } from './weatherChoice'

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
