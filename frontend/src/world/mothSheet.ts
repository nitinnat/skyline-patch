import type { NightHour } from '../api/types'
import { CHILLY } from './flock'
import { moonAt } from './moon'
import { hash, rng } from './plants/kit'
import { type Season, seasonOn } from './season'
import { sunPosition } from './sun'
import { type Visitor, visitorsOf } from './visitors'

// One night the sheet was out, under the day it starts: the temperature at dusk and at midnight, the strongest gust
// from dusk to dawn, and how much of the moon was lit.
export interface Night {
  date: string
  month: number
  season: Season
  duskF: number
  midnightF: number
  gustMph: number
  moonLit: number
}

export interface Caught {
  visitor: Visitor
  count: number
}

interface Place {
  latitude: number
  longitude: number
  timezone: string
}

// Yela and Holyoak, "Effects of moonlight and meteorological factors on light and bait trap catches of noctuid moths",
// Environmental Entomology 26(6), 1997: light-trap catches rose with temperature, some six- to ninefold over the nights
// they trapped, and fell as the moon grew fuller; moonlight and cloud together moved them about twofold; and wind
// lowered the moths' flight. The shape of each factor below is the game's own, in step with those findings.
export const CATCH_SOURCE = 'https://doi.org/10.1093/ee/26.6.1283'
const AT_THE_EDGE = 2
const WARMEST = 8
const STILL = 40

export const MOTHS = visitorsOf('moth')

// The moths the sheet may draw on a night: those in their season and months, and only a hardy one below CHILLY.
export const flying = ({ season, month, duskF, midnightF }: Night) =>
  MOTHS.filter(
    ({ seasons, months, hardy }) =>
      seasons.includes(season) && (!months || months.includes(month)) && (hardy || (duskF + midnightF) / 2 >= CHILLY),
  )

// How many moths a night brings to the sheet before chance: doubling every 10°F above CHILLY up to eightfold, half as
// many under a full moon, and fewer as the gusts rise.
export function expected({ duskF, midnightF, gustMph, moonLit }: Night) {
  const warmth = Math.min(WARMEST, 2 ** (((duskF + midnightF) / 2 - CHILLY) / 10))
  return AT_THE_EDGE * warmth * (1 - moonLit / 2) * Math.max(0.25, 1 - gustMph / STILL)
}

// The night's catch, the same every time it is drawn: a count about `expected`, each moth one of those flying, the
// commoner ones more often. A night with none flying catches nothing.
export function catchOf(night: Night): Caught[] {
  const out = flying(night)
  if (!out.length) return []
  const random = rng(hash(`moths ${night.date}`))
  const many = Math.floor(expected(night) * (0.6 + 0.8 * random()) + random())
  const total = out.reduce((sum, { rarity }) => sum + rarity, 0)
  const counts = new Map<Visitor, number>()
  for (let i = 0; i < many; i++) {
    let pick = random() * total
    const visitor = out.find(({ rarity }) => (pick -= rarity) < 0) ?? out[out.length - 1]
    counts.set(visitor, (counts.get(visitor) ?? 0) + 1)
  }
  return [...counts].map(([visitor, count]) => ({ visitor, count })).sort((a, b) => b.count - a.count)
}

const MINUTE = 60000
const HOUR = 60 * MINUTE

// "2026-07-14T21": the hour on the garden's wall clock, as the night hours are keyed.
export function wallHour(timeZone: string, instant: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}`
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T12:00Z`) + 24 * HOUR).toISOString().slice(0, 10)

// The sun's upper edge going under the horizon on the evening of `date`, searched from about local noon; null where
// it does not set.
export function sunsetOn(latitude: number, longitude: number, date: string) {
  const noon = Date.parse(`${date}T12:00Z`) - (longitude / 15) * HOUR
  for (let minutes = 0; minutes <= 16 * 60; minutes += 5) {
    const at = new Date(noon + minutes * MINUTE)
    if (sunPosition(latitude, longitude, at).elevation < -0.833) return at
  }
  return null
}

// Every night from `since` that has ended by six the next morning on the garden's wall clock and whose dusk and
// midnight hours were kept, newest first.
export function nightsOf(hours: NightHour[], { latitude, longitude, timezone }: Place, since: string, now: Date): Night[] {
  const byHour = new Map(hours.map((hour) => [hour.at.slice(0, 13), hour]))
  const clock = wallHour(timezone, now)
  const nights: Night[] = []
  for (let date = since; `${nextDay(date)}T06` <= clock; date = nextDay(date)) {
    const sunset = sunsetOn(latitude, longitude, date)
    if (!sunset) continue
    const duskKey = wallHour(timezone, new Date(sunset.getTime() + 30 * MINUTE))
    const dawnKey = `${nextDay(date)}T06`
    const dusk = byHour.get(duskKey)
    const midnight = byHour.get(`${nextDay(date)}T00`)
    if (!dusk || !midnight) continue
    const gusts = hours.filter(({ at }) => at.slice(0, 13) >= duskKey && at.slice(0, 13) <= dawnKey).map(({ gust_mph }) => gust_mph)
    nights.unshift({
      date,
      month: Number(date.slice(5, 7)),
      season: seasonOn(date, latitude).season,
      duskF: dusk.temp_f,
      midnightF: midnight.temp_f,
      gustMph: Math.max(...gusts),
      moonLit: moonAt(latitude, longitude, new Date(sunset.getTime() + 4 * HOUR)).lit,
    })
  }
  return nights
}
