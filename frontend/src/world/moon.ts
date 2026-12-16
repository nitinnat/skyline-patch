import { horizontal, RAD, sinceJ2000, sunCoords } from './sun'

// Where the moon stands and how much of it is lit. `phase` runs from 0 at new moon through 0.5 at full and back to 1.
export interface Moon {
  elevation: number
  azimuth: number
  lit: number
  phase: number
}

const EARTH_RADIUS_KM = 6378.14
const OBLIQUITY = 23.4393 * RAD

const turn = (degrees: number) => (((degrees % 360) + 360) % 360) * RAD

// The moon's geocentric place from the mean elements and the largest periodic terms of Meeus, Astronomical Algorithms
// (2nd ed.), chapter 47, tables 47.A and 47.B: good to a few tenths of a degree, under the moon's own width.
function moonCoords(n: number) {
  const t = n / 36525
  const mean = turn(218.3164477 + 481267.88123421 * t)
  const elongation = turn(297.8501921 + 445267.1114034 * t)
  const sun = turn(357.5291092 + 35999.0502909 * t)
  const anomaly = turn(134.9633964 + 477198.8675055 * t)
  const node = turn(93.272095 + 483202.0175233 * t)
  const longitude =
    mean +
    RAD *
      (6.288774 * Math.sin(anomaly) +
        1.274027 * Math.sin(2 * elongation - anomaly) +
        0.658314 * Math.sin(2 * elongation) +
        0.213618 * Math.sin(2 * anomaly) -
        0.185116 * Math.sin(sun) -
        0.114332 * Math.sin(2 * node))
  const latitude =
    RAD *
    (5.128122 * Math.sin(node) +
      0.280602 * Math.sin(anomaly + node) +
      0.277693 * Math.sin(anomaly - node) +
      0.173237 * Math.sin(2 * elongation - node))
  const distance =
    385000.56 -
    20905.355 * Math.cos(anomaly) -
    3699.111 * Math.cos(2 * elongation - anomaly) -
    2955.968 * Math.cos(2 * elongation) -
    569.925 * Math.cos(2 * anomaly)
  const ascension = Math.atan2(
    Math.sin(longitude) * Math.cos(OBLIQUITY) - Math.tan(latitude) * Math.sin(OBLIQUITY),
    Math.cos(longitude),
  )
  const declination = Math.asin(
    Math.sin(latitude) * Math.cos(OBLIQUITY) + Math.cos(latitude) * Math.sin(OBLIQUITY) * Math.sin(longitude),
  )
  return { longitude, latitude, distance, ascension, declination }
}

// How far round from new the moon is, from the elongation between its longitude and the sun's (Meeus, chapter 48).
const phaseAt = (n: number) => (((moonCoords(n).longitude - sunCoords(n).longitude) / (2 * Math.PI)) % 1 + 1) % 1

export function moonAt(lat: number, lon: number, date: Date): Moon {
  const n = sinceJ2000(date)
  const { longitude, latitude, distance, ascension, declination } = moonCoords(n)
  const seen = horizontal(lat, lon, n, ascension, declination)
  // Seen from the ground rather than the earth's centre, the moon stands lower by its parallax.
  const parallax = Math.asin(EARTH_RADIUS_KM / distance)
  const elevation = seen.elevation - Math.asin(Math.sin(parallax) * Math.cos(seen.elevation * RAD)) / RAD
  const apart = Math.acos(Math.cos(latitude) * Math.cos(longitude - sunCoords(n).longitude))
  return {
    elevation,
    azimuth: seen.azimuth,
    lit: (1 - Math.cos(apart)) / 2,
    phase: phaseAt(n),
  }
}

// The idealised moon of a scene with no clock: full, and opposite the sun.
export const opposite = ({ azimuth }: { azimuth: number }): Moon => ({
  elevation: 45,
  azimuth: (azimuth + 180) % 360,
  lit: 1,
  phase: 0.5,
})

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

// How far above the horizon the moon must stand to light the farm fully.
export const risen = (moon: Moon) => smooth(-1, 8, moon.elevation)

// How much light the moon sheds, from none when it is new or down to 1 when it is full and well up.
export const moonlight = (moon: Moon) => moon.lit * risen(moon)

const NAMES = [
  'New moon',
  'Waxing crescent',
  'First quarter',
  'Waxing gibbous',
  'Full moon',
  'Waning gibbous',
  'Last quarter',
  'Waning crescent',
] as const

export const phaseName = (phase: number) => NAMES[Math.round(phase * 8) % 8]

// The moon's upper edge touches the horizon, with the air's refraction, at this elevation of its centre.
const HORIZON = -0.833
const STEP_MS = 5 * 60_000
const SEARCH_MS = 49 * 3_600_000

// The next moonrise and moonset after `from`, found to the minute; either is null when the moon does not cross the
// horizon that way within two days, as happens near the poles.
export function moonTimes(lat: number, lon: number, from: Date) {
  const height = (ms: number) => moonAt(lat, lon, new Date(ms)).elevation - HORIZON
  let rise: Date | null = null
  let set: Date | null = null
  let before = height(from.getTime())
  for (let ms = from.getTime() + STEP_MS; ms <= from.getTime() + SEARCH_MS && !(rise && set); ms += STEP_MS) {
    const after = height(ms)
    const at = new Date(Math.round((ms - STEP_MS + (STEP_MS * before) / (before - after)) / 60_000) * 60_000)
    if (before < 0 && after >= 0) rise ??= at
    if (before >= 0 && after < 0) set ??= at
    before = after
  }
  return { rise, set }
}

const DAY_MS = 86_400_000
const MONTH_DAYS = 29.530589

// When the moon next reaches `phase` (0.5 for full, 0 for new) after `from`, to the minute: a guess from the mean month,
// then halving the two days either side of it.
export function nextPhase(phase: number, from: Date) {
  const past = (ms: number) => (phaseAt(sinceJ2000(new Date(ms))) - phase + 1) % 1
  const guess = from.getTime() + (1 - past(from.getTime())) * MONTH_DAYS * DAY_MS
  let low = Math.max(from.getTime(), guess - 2 * DAY_MS)
  let high = guess + 2 * DAY_MS
  while (high - low > 30_000) {
    const middle = (low + high) / 2
    if (past(middle) > 0.5) low = middle
    else high = middle
  }
  return new Date(Math.round(high / 60_000) * 60_000)
}
