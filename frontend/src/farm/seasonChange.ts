import type { Season } from '../world/season'

export type Turn = 'record' | 'play' | 'none'

// December's winter (summer in the south) runs into the next year and still counts as one season.
export function seasonKey(day: string, season: Season) {
  const [year, month] = day.split('-').map(Number)
  return `${month < 3 ? year - 1 : year}-${season}`
}

// The first visit ever only records the season. After that, any season other than the one last seen plays once, so an
// absence across several seasons plays only the current one.
export const turnFor = (seen: string | null, key: string): Turn => (seen === null ? 'record' : seen === key ? 'none' : 'play')
