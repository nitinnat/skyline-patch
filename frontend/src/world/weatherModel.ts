export type Condition =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy_rain'
  | 'snow'
  | 'storm'
  | 'unknown'

export interface Conditions {
  condition: Condition
  cloud_cover?: number | null
  precipitation_in?: number | null
  wind_mph?: number | null
  wind_direction_deg?: number | null
}

export interface WeatherLook {
  rain: number
  snow: number
  cloud: number
  fog: number
  wet: number
  storm: number
  wind: number
  windFrom: number
}

const BASE: Record<Condition, Omit<WeatherLook, 'wind' | 'windFrom'>> = {
  clear: { rain: 0, snow: 0, cloud: 0, fog: 0, wet: 0, storm: 0 },
  unknown: { rain: 0, snow: 0, cloud: 0, fog: 0, wet: 0, storm: 0 },
  partly_cloudy: { rain: 0, snow: 0, cloud: 0.4, fog: 0, wet: 0, storm: 0 },
  cloudy: { rain: 0, snow: 0, cloud: 0.8, fog: 0, wet: 0, storm: 0 },
  fog: { rain: 0, snow: 0, cloud: 0.6, fog: 1, wet: 0.2, storm: 0 },
  drizzle: { rain: 0.25, snow: 0, cloud: 0.75, fog: 0.15, wet: 0.6, storm: 0 },
  rain: { rain: 0.6, snow: 0, cloud: 0.85, fog: 0.2, wet: 1, storm: 0 },
  heavy_rain: { rain: 1, snow: 0, cloud: 0.95, fog: 0.3, wet: 1, storm: 0 },
  snow: { rain: 0, snow: 0.7, cloud: 0.8, fog: 0.25, wet: 0, storm: 0 },
  storm: { rain: 1, snow: 0, cloud: 1, fog: 0.3, wet: 1, storm: 1 },
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export const CLEAR: WeatherLook = { ...BASE.clear, wind: 5, windFrom: 0 }

export function lookFor({ condition, cloud_cover, precipitation_in, wind_mph, wind_direction_deg }: Conditions): WeatherLook {
  const base = BASE[condition] ?? BASE.unknown
  const known = condition !== 'unknown'
  const cover = known && cloud_cover != null && condition !== 'fog' ? clamp01(cloud_cover / 100) * 0.85 : 0
  const falling = base.rain > 0 && precipitation_in ? clamp01(Math.max(base.rain * 0.7, base.rain * 0.5 + (precipitation_in / 0.25) * 0.5)) : base.rain
  return {
    ...base,
    rain: falling,
    cloud: Math.max(base.cloud, cover),
    wind: known ? Math.max(0, wind_mph ?? 5) : 5,
    windFrom: known ? (wind_direction_deg ?? 0) : 0,
  }
}

const turn = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180

export function approach(current: WeatherLook, target: WeatherLook, dt: number, seconds = 3): WeatherLook {
  const k = 1 - Math.exp(-dt / (seconds / 3))
  const near = (a: number, b: number) => (Math.abs(b - a) < 0.002 ? b : a + (b - a) * k)
  return {
    rain: near(current.rain, target.rain),
    snow: near(current.snow, target.snow),
    cloud: near(current.cloud, target.cloud),
    fog: near(current.fog, target.fog),
    wet: near(current.wet, target.wet),
    storm: near(current.storm, target.storm),
    wind: near(current.wind, target.wind),
    windFrom: (current.windFrom + turn(current.windFrom, target.windFrom) * k + 360) % 360,
  }
}

export const settled = (a: WeatherLook, b: WeatherLook) =>
  (['rain', 'snow', 'cloud', 'fog', 'wet', 'storm', 'wind'] as const).every((key) => Math.abs(a[key] - b[key]) < 0.01) &&
  Math.abs(turn(a.windFrom, b.windFrom)) < 1

export const busy = (look: WeatherLook) => look.rain > 0.01 || look.snow > 0.01 || look.storm > 0.01

// Where the wind blows to, in radians from north, and how fast, in feet a second.
const downwind = (look: WeatherLook) => ((look.windFrom + 180) * Math.PI) / 180
const feetPerSecond = (look: WeatherLook) => look.wind * 1.47

export const windEast = (look: WeatherLook) => Math.sin(downwind(look)) * feetPerSecond(look)

export function windVector(look: WeatherLook) {
  return { x: windEast(look), z: -Math.cos(downwind(look)) * feetPerSecond(look) }
}
