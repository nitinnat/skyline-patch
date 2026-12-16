import { RAD, sinceJ2000, sunCoords } from '../world/sun'

const DAY_MS = 86_400_000
const DEGREES_A_DAY = 360 / 365.2422

export const sunLongitude = (ms: number) => (((sunCoords(sinceJ2000(new Date(ms))).longitude / RAD) % 360) + 360) % 360

// When the sun next stands at `longitude` degrees along the ecliptic of the date after `from`, to the minute: a guess
// from its mean pace, then halving the two days either side of it.
export function sunReaches(longitude: number, from: Date) {
  const ahead = (ms: number) => (longitude - sunLongitude(ms) + 360) % 360
  const guess = from.getTime() + (ahead(from.getTime()) / DEGREES_A_DAY) * DAY_MS
  let low = Math.max(from.getTime(), guess - 2 * DAY_MS)
  let high = guess + 2 * DAY_MS
  while (high - low > 30_000) {
    const middle = (low + high) / 2
    if (ahead(middle) < 180) low = middle
    else high = middle
  }
  return new Date(Math.round(high / 60_000) * 60_000)
}

export type Turn = 'march' | 'june' | 'september' | 'december'

const TURNS: { turn: Turn; longitude: number }[] = [
  { turn: 'march', longitude: 0 },
  { turn: 'june', longitude: 90 },
  { turn: 'september', longitude: 180 },
  { turn: 'december', longitude: 270 },
]

// The next equinox or solstice after `from`.
export function nextTurn(from: Date) {
  return TURNS.map(({ turn, longitude }) => ({ turn, at: sunReaches(longitude, from) })).reduce((soonest, next) =>
    next.at < soonest.at ? next : soonest,
  )
}

export interface Shower {
  name: string
  // The solar longitude of the peak, J2000, in degrees.
  peak: number
  // Zenithal hourly rate: the meteors an hour one observer would see at the peak with the radiant overhead in a dark sky.
  zhr: number
  declination: number
}

// The major annual showers of the Working List of Visual Meteor Showers (Table 5), International Meteor Organization
// 2026 Meteor Shower Calendar, ed. J. Rendtel, IMO INFO(3-25), https://www.imo.net/files/meteor-shower/cal2026.pdf
export const SHOWERS: Shower[] = [
  { name: 'Quadrantids', peak: 283.15, zhr: 80, declination: 49 },
  { name: 'Lyrids', peak: 32.32, zhr: 18, declination: 34 },
  { name: 'Eta Aquariids', peak: 45.5, zhr: 50, declination: -1 },
  { name: 'Southern Delta Aquariids', peak: 128, zhr: 25, declination: -16 },
  { name: 'Perseids', peak: 140, zhr: 100, declination: 58 },
  { name: 'Orionids', peak: 208, zhr: 20, declination: 16 },
  { name: 'Leonids', peak: 235.27, zhr: 15, declination: 22 },
  { name: 'Geminids', peak: 262.2, zhr: 150, declination: 33 },
  { name: 'Ursids', peak: 270.7, zhr: 10, declination: 76 },
]

// A radiant that never climbs this high over his garden shows too few meteors to watch for.
const LOWEST_RADIANT = 20

// J2000 longitudes move with the equinox by about 1.397 degrees a century (Meeus, chapter 21).
export const ofDate = (longitude: number, at: Date) => longitude + (1.3969713 * sinceJ2000(at)) / 36525

// The showers whose radiant rises well above a horizon at `latitude`.
export const showersSeen = (latitude: number) => SHOWERS.filter(({ declination }) => 90 - Math.abs(latitude - declination) >= LOWEST_RADIANT)

// The next shower peak after `from` whose radiant rises well above his horizon.
export function nextShower(latitude: number, from: Date) {
  return showersSeen(latitude)
    .map((shower) => ({ shower, at: sunReaches(ofDate(shower.peak, from), from) }))
    .reduce<{ shower: Shower; at: Date } | null>((soonest, next) => (soonest && soonest.at <= next.at ? soonest : next), null)
}
