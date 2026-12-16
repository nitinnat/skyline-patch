import { describe, expect, it } from 'vitest'
import { SHOWERS } from '../calendar/sky'
import { occasionAt } from './occasion'

const HOUR = 3_600_000
const shifted = (iso: string, hours: number) => new Date(new Date(iso).getTime() + hours * HOUR)

// The 2026 maxima of the International Meteor Organization's 2026 Meteor Shower Calendar, ed. J. Rendtel,
// https://www.imo.net/files/meteor-shower/cal2026.pdf, at noon UT where it gives only the day.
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

// Earth's Seasons, U.S. Naval Observatory Astronomical Applications, https://aa.usno.navy.mil/api/seasons?year=2026
const SOLSTICES_2026 = ['2026-06-21T08:24Z', '2026-12-21T20:50Z']
const EQUINOXES_2026 = ['2026-03-20T14:46Z', '2026-09-23T00:05Z']

describe('meteors', () => {
  it.each(SHOWERS)('the $name fall on the night of their IMO peak and on no night two days off', ({ name, zhr }) => {
    const peak = IMO_2026[name]
    for (const hours of [-6, 0, 6]) expect(occasionAt(40, shifted(peak, hours)).meteors).toBe(zhr)
    for (const hours of [-48, 48]) expect(occasionAt(40, shifted(peak, hours)).meteors).toBe(0)
  })

  it('leaves out a shower whose radiant stays low over the garden', () => {
    expect(occasionAt(40, new Date(IMO_2026.Ursids)).meteors).toBe(10)
    expect(occasionAt(-35, new Date(IMO_2026.Ursids)).meteors).toBe(0)
  })

  it('falls on no ordinary night', () => {
    expect(occasionAt(40, new Date('2026-03-01T06:00Z')).meteors).toBe(0)
  })
})

describe('solstice light', () => {
  it.each(SOLSTICES_2026)('is whole on the day of the %s solstice and gone two days off', (at) => {
    for (const hours of [-12, 0, 12]) expect(occasionAt(40, shifted(at, hours)).golden).toBeGreaterThan(0.9)
    for (const hours of [-48, 48]) expect(occasionAt(40, shifted(at, hours)).golden).toBe(0)
  })

  it.each(EQUINOXES_2026)('does not come at the %s equinox', (at) => {
    expect(occasionAt(40, new Date(at)).golden).toBe(0)
  })
})
