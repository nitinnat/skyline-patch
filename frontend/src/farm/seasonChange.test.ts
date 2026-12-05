import { describe, expect, it } from 'vitest'
import { seasonOn } from '../world/season'
import { seasonKey, turnFor } from './seasonChange'

const keyOn = (day: string, latitude = 40) => seasonKey(day, seasonOn(day, latitude).season)

// Each visit plays what `turnFor` says, then remembers the key, as the farm does.
function visit(days: string[], seen: string | null = null) {
  const played: string[] = []
  for (const day of days) {
    const key = keyOn(day)
    const turn = turnFor(seen, key)
    if (turn === 'play') played.push(key)
    if (turn !== 'none') seen = key
  }
  return played
}

describe('season turns', () => {
  it('names a season by the year it began in, so one winter is one season', () => {
    expect(keyOn('2026-12-01')).toBe('2026-winter')
    expect(keyOn('2027-02-28')).toBe('2026-winter')
    expect(keyOn('2027-03-01')).toBe('2027-spring')
    expect(keyOn('2026-12-20', -33)).toBe('2026-summer')
    expect(keyOn('2027-01-20', -33)).toBe('2026-summer')
  })

  it('plays once for each new season and never twice', () => {
    expect(visit(['2026-08-20', '2026-09-01', '2026-09-01', '2026-10-15', '2026-12-01', '2027-01-30'])).toEqual([
      '2026-autumn',
      '2026-winter',
    ])
  })

  it('only records the season on the first visit ever', () => {
    expect(turnFor(null, '2026-autumn')).toBe('record')
    expect(visit(['2026-10-01', '2026-10-02'])).toEqual([])
  })

  it('after an absence across two seasons plays once, for the current season', () => {
    expect(visit(['2027-04-10', '2027-04-11'], '2026-autumn')).toEqual(['2027-spring'])
  })
})
