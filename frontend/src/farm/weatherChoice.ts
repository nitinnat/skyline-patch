import { useState } from 'react'
import type { Condition, WeatherNow } from '../api/types'
import { PREVIEW_TEMPERATURE, type Season } from '../world/season'

export const CHOICE_LABELS = {
  live: 'Live',
  clear: 'Clear',
  cloudy: 'Cloudy',
  fog: 'Fog',
  drizzle: 'Drizzle',
  rain: 'Rain',
  heavy_rain: 'Heavy rain',
  snow: 'Snow',
  storm: 'Storm',
  windy: 'Windy',
}

export type Choice = keyof typeof CHOICE_LABELS

const SYNTHETIC: Record<Exclude<Choice, 'live'>, [Condition, number, number, number]> = {
  clear: ['clear', 5, 0, 4],
  cloudy: ['cloudy', 95, 0, 6],
  fog: ['fog', 100, 0, 2],
  drizzle: ['drizzle', 90, 0.01, 5],
  rain: ['rain', 100, 0.12, 8],
  heavy_rain: ['heavy_rain', 100, 0.45, 14],
  snow: ['snow', 100, 0.08, 6],
  storm: ['storm', 100, 0.5, 28],
  windy: ['clear', 20, 0, 25],
}

// Snow falls below freezing, so a chosen snowfall brings its own cold when the live reading is warmer.
const SNOW_F = 30

export function weatherFor(choice: Choice, live: WeatherNow | undefined): WeatherNow | undefined {
  if (choice === 'live') return live
  const [condition, cloud_cover, precipitation_in, wind_mph] = SYNTHETIC[choice]
  const temperature = live?.temperature_f ?? null
  return {
    condition,
    temperature_f: choice === 'snow' ? Math.min(temperature ?? SNOW_F, SNOW_F) : temperature,
    cloud_cover,
    precipitation_in,
    wind_mph,
    wind_direction_deg: live?.wind_direction_deg ?? 225,
    is_day: live?.is_day ?? null,
    observed_at: live?.observed_at ?? null,
    dry_days: live?.dry_days ?? null,
    yesterday_wind_deg: live?.yesterday_wind_deg ?? null,
  }
}

// A previewed season brings its own temperature, so the live reading never says December in a summer preview.
export const previewed = (weather: WeatherNow | undefined, season: Season | null) =>
  weather && season ? { ...weather, temperature_f: PREVIEW_TEMPERATURE[season] } : weather

const KEY = 'garden.weather-choice'

const isChoice = (value: string | null): value is Choice => value !== null && Object.hasOwn(CHOICE_LABELS, value)

function stored(): Choice {
  try {
    const value = window.localStorage.getItem(KEY)
    return isChoice(value) ? value : 'live'
  } catch {
    return 'live'
  }
}

export function useWeatherChoice() {
  const [choice, setChoice] = useState(stored)
  const choose = (next: Choice) => {
    setChoice(next)
    try {
      window.localStorage.setItem(KEY, next)
    } catch {
      // Private windows and blocked storage keep the choice for this visit only.
    }
  }
  return [choice, choose] as const
}
