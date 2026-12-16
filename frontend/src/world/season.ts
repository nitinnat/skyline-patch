export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const

export type Season = (typeof SEASONS)[number]
export type SeasonMix = Record<Season, number>

export interface SeasonNow {
  season: Season
  progress: number
  mix: SeasonMix
}

const DAY_MS = 86400000
const BLEND_DAYS = 7
const BOUNDARY_MONTHS = [2, 5, 8, 11]

export const only = (season: Season): SeasonMix => ({ spring: 0, summer: 0, autumn: 0, winter: 0, [season]: 1 })

const isSeason = (value: string | null): value is Season => SEASONS.some((season) => season === value)
const smooth = (t: number) => t * t * (3 - 2 * t)

// Meteorological seasons (spring from 1 March in the north, 1 September in the south), with the week either side of
// each boundary blending into its neighbour. `date` is a calendar day, YYYY-MM-DD.
export function seasonOn(date: string, latitude: number): SeasonNow {
  const [year, month, day] = date.split('-').map(Number)
  const today = Date.UTC(year, month - 1, day) / DAY_MS + 0.5
  const boundaries = [year - 1, year].flatMap((y) => BOUNDARY_MONTHS.map((m) => Date.UTC(y, m, 1) / DAY_MS))
  boundaries.push(Date.UTC(year + 1, BOUNDARY_MONTHS[0], 1) / DAY_MS)
  let at = 0
  while (boundaries[at + 1] <= today) at++
  const start = boundaries[at]
  const end = boundaries[at + 1]
  const index = (at + (latitude < 0 ? 2 : 0)) % 4
  const season = SEASONS[index]
  const mix = only(season)
  const toNext = 0.5 * smooth(Math.max(0, 1 - (end - today) / BLEND_DAYS))
  const fromLast = 0.5 * smooth(Math.max(0, 1 - (today - start) / BLEND_DAYS))
  mix[SEASONS[(index + 1) % 4]] += toNext
  mix[SEASONS[(index + 3) % 4]] += fromLast
  mix[season] -= toNext + fromLast
  return { season, progress: (today - start) / (end - start), mix }
}

// The month a moment in a season falls in, from 1 for January, as the northern year counts it: in either half of the
// world the first third of spring is March.
export const monthOf = ({ season, progress }: SeasonNow) => ((SEASONS.indexOf(season) * 3 + 2 + Math.min(2, Math.floor(progress * 3))) % 12) + 1

export const gardenDay = (timeZone: string, now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(now)

// In development `?season=autumn` forces a season, for previewing and verification.
export function previewSeason(search = window.location.search) {
  const forced = import.meta.env.DEV ? new URLSearchParams(search).get('season') : null
  return isSeason(forced) ? forced : null
}

// The day each previewed season shows, from the middle of its months as the northern year counts them.
const MIDDLE: Record<Season, string> = { spring: '04-15', summer: '07-15', autumn: '10-15', winter: '01-15' }

// The calendar day the farm lives, YYYY-MM-DD: today at the garden, or in a season preview the middle of that season.
export function farmDay(timeZone: string, now = new Date(), search = window.location.search) {
  const forced = previewSeason(search)
  const day = gardenDay(timeZone, now)
  return forced ? `${day.slice(0, 4)}-${MIDDLE[forced]}` : day
}

// A typical afternoon in each season, in °F, for the preview's weather.
export const PREVIEW_TEMPERATURE: Record<Season, number> = { spring: 64, summer: 84, autumn: 58, winter: 30 }

export function seasonNow(latitude: number, timeZone: string, now = new Date(), search = window.location.search): SeasonNow {
  const forced = previewSeason(search)
  if (forced) return { season: forced, progress: 0.5, mix: only(forced) }
  return seasonOn(gardenDay(timeZone, now), latitude)
}

export function seasonLabel({ season, progress }: SeasonNow) {
  return progress < 1 / 3 ? `Early ${season}` : progress < 2 / 3 ? `Mid-${season}` : `Late ${season}`
}
