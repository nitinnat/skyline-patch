export type Phase = 'day' | 'dusk' | 'night'

export interface SunPhase {
  elevation: number
  azimuth: number
  phase: Phase
  day: number
  dusk: number
  night: number
}

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

export const RAD = Math.PI / 180

export const sinceJ2000 = (date: Date) => date.getTime() / 86400000 + 2440587.5 - 2451545

// The sun's ecliptic longitude, right ascension and declination, in radians, `n` days after J2000.
export function sunCoords(n: number) {
  const meanLongitude = 280.46 + 0.9856474 * n
  const anomaly = (357.528 + 0.9856003 * n) * RAD
  const longitude = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const obliquity = (23.439 - 0.0000004 * n) * RAD
  return {
    longitude,
    ascension: Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude)),
    declination: Math.asin(Math.sin(obliquity) * Math.sin(longitude)),
  }
}

// The elevation and azimuth, in degrees, of a body at a right ascension and declination seen from a place `n` days after
// J2000.
export function horizontal(lat: number, lon: number, n: number, ascension: number, declination: number) {
  const sidereal = (280.46061837 + 360.98564736629 * n + lon) * RAD
  const hour = sidereal - ascension
  const phi = lat * RAD
  const elevation = Math.asin(
    Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hour),
  )
  const azimuth = Math.atan2(
    -Math.sin(hour),
    Math.tan(declination) * Math.cos(phi) - Math.sin(phi) * Math.cos(hour),
  )
  return { elevation: elevation / RAD, azimuth: (azimuth / RAD + 360) % 360 }
}

export function sunPosition(lat: number, lon: number, date: Date) {
  const n = sinceJ2000(date)
  const { ascension, declination } = sunCoords(n)
  return horizontal(lat, lon, n, ascension, declination)
}

// Hours from sunrise to sunset at `lat` on the day of `date`, from the sun's declination at noon UTC: sunrise and
// sunset are when the sun's upper edge meets the horizon under standard refraction, 0.833 degrees below it.
export function dayLength(lat: number, date: Date) {
  const noon = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12)
  const { declination } = sunCoords(sinceJ2000(new Date(noon)))
  const phi = lat * RAD
  const cosHour = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination))
  return (24 * Math.acos(Math.min(1, Math.max(-1, cosHour)))) / Math.PI
}

export function sunPhase(lat: number, lon: number, date: Date): SunPhase {
  const { elevation, azimuth } = sunPosition(lat, lon, date)
  const night = 1 - smooth(-10, -2, elevation)
  const day = smooth(0, 10, elevation)
  return {
    elevation,
    azimuth,
    phase: elevation > 6 ? 'day' : elevation < -6 ? 'night' : 'dusk',
    day,
    night,
    dusk: 1 - day - night,
  }
}

// The sun's centre sits this far below the horizon as its upper edge sets, with the air's refraction.
const SET = -0.833
const MINUTE = 60000

// The last sunset at or before `now`, looked for back over `within` minutes, or null if the sun has not set in them.
export function sunsetBefore(lat: number, lon: number, now: Date, within = 240) {
  const at = (minutes: number) => sunPosition(lat, lon, new Date(now.getTime() - minutes * MINUTE)).elevation
  if (at(0) >= SET) return null
  for (let back = 1; back <= within; back++) if (at(back) >= SET) return new Date(now.getTime() - (back - 0.5) * MINUTE)
  return null
}
