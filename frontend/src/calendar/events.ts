import type { Firsts, PlantDay, Sighting } from '../api/types'
import { onDay } from '../garden/Journal'
import { moonAt, nextPhase } from '../world/moon'
import { gardenDay } from '../world/season'
import { VISITORS } from '../world/visitors'
import { nextShower, nextTurn, type Turn } from './sky'

export type ComingKind = 'full-moon' | 'new-moon' | 'solstice' | 'equinox' | 'shower' | 'bloom' | 'frost'

// Something to look forward to. `at` orders the list; one with none is not yet known and comes last.
export interface Coming {
  kind: ComingKind
  title: string
  when: string
  note: string
  at: number | null
}

export type FirstKind = 'frost' | 'snow' | 'flower' | 'harvest' | 'visitor'

export interface First {
  kind: FirstKind
  title: string
  on: string
  detail: string | null
}

const DAY_MS = 86_400_000
const HALF_YEAR_DAYS = 182

const TURNS: Record<Turn, [ComingKind, string, string, string]> = {
  march: ['equinox', 'Spring equinox', 'Autumn equinox', 'Day and night run about even'],
  june: ['solstice', 'Summer solstice', 'Winter solstice', ''],
  september: ['equinox', 'Autumn equinox', 'Spring equinox', 'Day and night run about even'],
  december: ['solstice', 'Winter solstice', 'Summer solstice', ''],
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)
const dayOf = (day: string) => Date.parse(`${day}T12:00:00Z`)
const shortDay = (day: string) => onDay(day, { month: 'short', day: 'numeric' })

// The same month and day as `day`, next on or after `today`.
function anniversary(day: string, today: string) {
  const year = Number(today.slice(0, 4))
  const same = `${year}${day.slice(4)}`
  return same >= today ? same : `${year + 1}${day.slice(4)}`
}

function frostAhead(firsts: Firsts, today: string): Coming | null {
  if (firsts.first_frost) return null
  const last = firsts.last_first_frost
  if (!last) {
    return {
      kind: 'frost',
      title: 'First frost',
      when: 'Not yet known',
      note: 'Expected from your own garden once it has measured a whole autumn',
      at: null,
    }
  }
  const next = anniversary(last, today)
  const lastWords = `Last season's first frost came on ${onDay(last, { month: 'short', day: 'numeric', year: 'numeric' })}`
  return (dayOf(next) - dayOf(today)) / DAY_MS > HALF_YEAR_DAYS
    ? { kind: 'frost', title: 'First frost', when: 'Not yet this season', note: lastWords, at: null }
    : { kind: 'frost', title: 'First frost', when: `Around ${shortDay(next)}`, note: lastWords, at: dayOf(next) }
}

function bloomAhead({ bloom }: Firsts): Coming {
  return bloom
    ? {
        kind: 'bloom',
        title: 'First bloom',
        when: `Around ${bloom.around}`,
        note: `${capital(bloom.name)} is expected to flower first`,
        at: dayOf(bloom.on),
      }
    : {
        kind: 'bloom',
        title: 'First bloom',
        when: 'Not yet known',
        note: 'Expected from your plants once one of them has a flowering time ahead',
        at: null,
      }
}

// What is coming in the real sky over his garden and, once `firsts` has loaded, in the garden itself, soonest first.
export function comingEvents({
  latitude,
  longitude,
  timeZone,
  now,
  firsts,
}: {
  latitude: number
  longitude: number
  timeZone: string
  now: Date
  firsts?: Firsts
}): Coming[] {
  const date = (at: Date) => at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone })
  const time = (at: Date) =>
    at.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone })
  const today = gardenDay(timeZone, now)
  const full = nextPhase(0.5, now)
  const fresh = nextPhase(0, now)
  const turn = nextTurn(now)
  const [kind, north, south, even] = TURNS[turn.turn]
  const longest = (turn.turn === 'june') === latitude >= 0
  const shower = nextShower(latitude, now)
  const sky: Coming[] = [
    { kind: 'full-moon', title: 'Full moon', when: time(full), note: 'The whole face lit', at: full.getTime() },
    { kind: 'new-moon', title: 'New moon', when: time(fresh), note: 'The darkest nights of the month for stars', at: fresh.getTime() },
    {
      kind,
      title: latitude >= 0 ? north : south,
      when: date(turn.at),
      note: even || (longest ? 'The longest day of the year' : 'The shortest day of the year'),
      at: turn.at.getTime(),
    },
  ]
  if (shower) {
    const lit = Math.round(moonAt(latitude, longitude, shower.at).lit * 100)
    sky.push({
      kind: 'shower',
      title: `${shower.shower.name} peak`,
      when: date(shower.at),
      note: `Up to ${shower.shower.zhr} meteors an hour in a dark sky; the moon ${lit}% lit`,
      at: shower.at.getTime(),
    })
  }
  const garden = firsts ? [bloomAhead(firsts), frostAhead(firsts, today)].filter((event) => event !== null) : []
  return [...sky, ...garden].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity))
}

const weatherFirst = (kind: FirstKind, title: string, on: string | null | undefined): First[] =>
  on ? [{ kind, title, on, detail: null }] : []
const plantFirst = (kind: FirstKind, title: string, day: PlantDay | null | undefined): First[] =>
  day ? [{ kind, title, on: day.on, detail: capital(day.name) }] : []

// What his garden did first this year, from its own records, in the order it happened.
export function pastFirsts(firsts: Firsts | undefined, sightings: Sighting[], timeZone: string, now: Date): First[] {
  const year = gardenDay(timeZone, now).slice(0, 4)
  return [
    ...weatherFirst('frost', 'First frost of the season', firsts?.first_frost),
    ...weatherFirst('snow', 'First snow of the season', firsts?.first_snow),
    ...plantFirst('flower', 'First flower', firsts?.first_flower),
    ...plantFirst('harvest', 'First harvest', firsts?.first_harvest),
    ...sightings.flatMap(({ kind, first_seen_at }): First[] => {
      const visitor = VISITORS.find(({ key }) => key === kind)
      if (!first_seen_at) return []
      const on = gardenDay(timeZone, new Date(first_seen_at))
      return visitor && on.startsWith(year) ? [{ kind: 'visitor', title: 'First visit', on, detail: visitor.name }] : []
    }),
  ].sort((a, b) => a.on.localeCompare(b.on))
}
