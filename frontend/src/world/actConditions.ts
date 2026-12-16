import type { WildAct } from './flock'
import { sunPosition } from './sun'

// The month on the farm, and the hours since the sun last rose and last set there (Infinity where it has not in two
// days).
export interface Moment {
  month: number
  sinceRise: number
  sinceSet: number
}

// The real weather the visitors feel: the temperature, whether it is raining, and the whole days in a row before today
// without measurable rain, each null when not known.
export interface Outside {
  temperatureF: number | null
  wet: boolean
  dryDays: number | null
}

export interface TimedAct {
  act: WildAct
  label: string
  visitors: readonly string[]
  condition: string
  hint: string
  caption: string
  source: string
  holds: (now: Moment, weather: Outside) => boolean
}

const up = ({ sinceRise, sinceSet }: Moment) => sinceRise < sinceSet
const within = (now: Moment, from: number, to: number) => now.month >= from && now.month <= to
const below = ({ temperatureF }: Outside, f: number) => temperatureF !== null && temperatureF < f

// Too cold to be a warm night for a toad, in °F: the farm's own line below which no insect is out.
const WARM_NIGHT_F = 50
// A monarch's flight muscles must reach this before it can fly, in °F.
const FLIGHT_MUSCLE_F = 55
// Whole days without rain before the soil is dry enough to dust in.
const DRY_SPELL = 2

// The acts that happen only at a real hour, in a real season or in real weather, each with the condition the farm
// holds it to and where that behaviour is recorded.
export const TIMED_ACTS: readonly TimedAct[] = [
  {
    act: 'sing',
    label: 'Dawn song',
    visitors: ['american_robin', 'northern_cardinal', 'song_sparrow', 'house_wren', 'eastern_bluebird'],
    condition: 'March to May, in the first hour after sunrise',
    hint: 'Early mornings in spring',
    caption: 'From March through May songbirds sing at daybreak to find a mate: the dawn chorus.',
    source: 'https://www.nationalgeographic.com/animals/article/birds-dawn-chorus',
    holds: (now) => within(now, 3, 5) && up(now) && now.sinceRise < 1,
  },
  {
    act: 'bask',
    label: 'Basking',
    visitors: ['monarch'],
    condition: `In daylight without rain, below ${FLIGHT_MUSCLE_F} °F`,
    hint: 'Chilly, dry, sunny mornings',
    caption: `On chilly sunny mornings a monarch spreads its wings to the sun until its flight muscles reach ${FLIGHT_MUSCLE_F} °F.`,
    source: 'https://journeynorth.org/resources/monarch-temperature-and-survival',
    holds: (now, weather) => up(now) && !weather.wet && below(weather, FLIGHT_MUSCLE_F),
  },
  {
    act: 'dust',
    label: 'Dust bathing',
    visitors: ['house_wren'],
    condition: `Not raining, after ${DRY_SPELL} or more days without measurable rain`,
    hint: 'Dry spells, a few days after the last rain',
    caption: 'Wrens take dust baths, and dusting is seen most where the ground is dry.',
    source: 'https://web.stanford.edu/group/stanfordbirds/text/essays/Bathing_and_Dusting.html',
    holds: (_, { wet, dryDays }) => !wet && dryDays !== null && dryDays >= DRY_SPELL,
  },
  {
    act: 'croak',
    label: 'Calling',
    visitors: ['american_toad'],
    condition: `March to July, after sunset, at ${WARM_NIGHT_F} °F or more, raining or after rain yesterday`,
    hint: 'Warm, wet evenings from March to July',
    caption: 'American toads breed from March to July and are most active when it is warm and humid, the males trilling for 4 to 20 seconds.',
    source: 'https://animaldiversity.org/accounts/Anaxyrus_americanus/',
    holds: (now, weather) =>
      within(now, 3, 7) && !up(now) && weather.temperatureF !== null && !below(weather, WARM_NIGHT_F) && (weather.wet || weather.dryDays === 0),
  },
  {
    act: 'cache',
    label: 'Caching food',
    visitors: ['black_capped_chickadee'],
    condition: 'September to November, in daylight',
    hint: 'Autumn days',
    caption: 'Every fall black-capped chickadees cache thousands of seeds and insects to see them through the winter.',
    source: 'https://www.smithsonianmag.com/smart-news/black-capped-chickadees-are-masters-of-memory-and-scientists-are-finding-out-why-180984064/',
    holds: (now) => within(now, 9, 11) && up(now),
  },
]

// Acts that only the visitors listed for them do; every other act is free to any visitor not listed for it.
const LISTED_ONLY = new Set<WildAct>(['sing', 'cache', 'dust'])

const timed = (visitor: string, act: WildAct) => TIMED_ACTS.find((row) => row.act === act && row.visitors.includes(visitor))

export function canAct(visitor: string, act: WildAct, now: Moment, weather: Outside) {
  const row = timed(visitor, act)
  return row ? row.holds(now, weather) : !LISTED_ONLY.has(act)
}

export const timedFor = (visitor: string) => TIMED_ACTS.filter((row) => row.visitors.includes(visitor))

// The sun's upper edge on the horizon, allowing for refraction, in degrees of elevation.
const HORIZON = -0.833
const HOUR = 3600000
const STEP = 1 / 6
const LOOK_BACK = 48

export function sunClock(latitude: number, longitude: number, at: Date): Pick<Moment, 'sinceRise' | 'sinceSet'> {
  const risen = (hoursAgo: number) => sunPosition(latitude, longitude, new Date(at.getTime() - hoursAgo * HOUR)).elevation > HORIZON
  const turn = (from: number) => {
    const was = risen(from)
    let hi = from
    while (hi < LOOK_BACK && risen(hi) === was) hi += STEP
    if (hi >= LOOK_BACK) return Infinity
    let lo = hi - STEP
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2
      if (risen(mid) === was) lo = mid
      else hi = mid
    }
    return hi
  }
  const last = turn(0)
  const before = last === Infinity ? Infinity : turn(last)
  return risen(0) ? { sinceRise: last, sinceSet: before } : { sinceRise: before, sinceSet: last }
}
