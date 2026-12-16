import { describe, expect, it } from 'vitest'
import { nextShower, nextTurn, SHOWERS } from './sky'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

// Earth's Seasons, U.S. Naval Observatory Astronomical Applications, https://aa.usno.navy.mil/api/seasons?year=2026
// and ?year=2027, in UT.
const USNO = [
  ['2026-03-20T14:46Z', 'march'],
  ['2026-06-21T08:24Z', 'june'],
  ['2026-09-23T00:05Z', 'september'],
  ['2026-12-21T20:50Z', 'december'],
  ['2027-03-20T20:25Z', 'march'],
  ['2027-06-21T14:11Z', 'june'],
  ['2027-09-23T06:02Z', 'september'],
  ['2027-12-22T02:42Z', 'december'],
] as const

// The 2026 maxima of the International Meteor Organization's 2026 Meteor Shower Calendar, at noon UT where it gives
// only the day.
const IMO_2026: Record<string, string> = {
  Quadrantids: '2026-01-03T21:00Z',
  Lyrids: '2026-04-22T19:40Z',
  'Eta Aquariids': '2026-05-06T12:00Z',
  'Southern Delta Aquariids': '2026-07-31T12:00Z',
  Perseids: '2026-08-13T03:00Z',
  Orionids: '2026-10-21T12:00Z',
  Leonids: '2026-11-17T23:45Z',
  Geminids: '2026-12-14T14:00Z',
  Ursids: '2026-12-22T22:00Z',
}

describe('nextTurn', () => {
  it.each(USNO)('finds %s, the %s turn, within a quarter hour of the USNO table', (at, turn) => {
    const found = nextTurn(new Date(new Date(at).getTime() - 30 * 24 * HOUR))
    expect(found.turn).toBe(turn)
    expect(Math.abs(found.at.getTime() - new Date(at).getTime())).toBeLessThanOrEqual(15 * MINUTE)
  })

  it('moves on to the next turn once one has passed', () => {
    expect(nextTurn(new Date('2026-12-21T21:00Z'))).toMatchObject({ turn: 'march' })
  })
})

describe('nextShower', () => {
  it.each(SHOWERS)('puts the $name peak within half a day of the IMO date for 2026', (shower) => {
    const expected = new Date(IMO_2026[shower.name]).getTime()
    const found = nextShower(shower.declination, new Date(expected - 5 * 24 * HOUR))
    expect(found?.shower.name).toBe(shower.name)
    expect(Math.abs((found?.at.getTime() ?? 0) - expected)).toBeLessThanOrEqual(12 * HOUR)
  })

  it('leaves out showers whose radiant stays low over the garden', () => {
    expect(nextShower(40, new Date('2026-12-16T00:00Z'))?.shower.name).toBe('Ursids')
    expect(nextShower(-35, new Date('2026-12-16T00:00Z'))?.shower.name).toBe('Lyrids')
  })
})
