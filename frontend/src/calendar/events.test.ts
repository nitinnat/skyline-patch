import { describe, expect, it } from 'vitest'
import type { Firsts } from '../api/types'
import { unseen } from '../test/handlers'
import { VISITORS } from '../world/visitors'
import { comingEvents, pastFirsts } from './events'

const NOW = new Date('2026-12-16T18:00:00Z')
const TZ = 'America/Chicago'
const NONE: Firsts = {
  year: 2026,
  first_frost: null,
  first_snow: null,
  last_first_frost: null,
  first_flower: null,
  first_harvest: null,
  bloom: null,
  due: [],
}

const coming = (firsts: Firsts | undefined, latitude = 40, now = NOW) =>
  comingEvents({ latitude, longitude: -100, timeZone: TZ, now, firsts })

describe('comingEvents', () => {
  it('lists the solstice, the shower, the moons and his garden, soonest first and the unknown last', () => {
    expect(coming(NONE).map(({ title, when }) => [title, when])).toEqual([
      ['Winter solstice', 'Mon, Dec 21'],
      ['Ursids peak', 'Tue, Dec 22'],
      ['Full moon', expect.stringMatching(/^Wed, Dec 23/)],
      ['New moon', expect.stringMatching(/^Thu, Jan 7/)],
      ['First bloom', 'Not yet known'],
      ['First frost', 'Not yet known'],
    ])
  })

  it('names the turns for his hemisphere and leaves out showers below his horizon', () => {
    const south = coming(NONE, -35)
    expect(south.find(({ kind }) => kind === 'solstice')).toMatchObject({
      title: 'Summer solstice',
      note: 'The longest day of the year',
    })
    expect(south.find(({ kind }) => kind === 'shower')?.title).toBe('Lyrids peak')
  })

  it('gives the shower its rate from the IMO table and the moonlight on the night', () => {
    expect(coming(NONE).find(({ kind }) => kind === 'shower')?.note).toMatch(
      /^Up to 10 meteors an hour in a dark sky; the moon \d+% lit$/,
    )
  })

  it('expects the first frost on the day last season brought it', () => {
    const autumn = coming({ ...NONE, last_first_frost: '2025-10-28' }, 40, new Date('2026-09-01T18:00:00Z'))
    expect(autumn.find(({ kind }) => kind === 'frost')).toMatchObject({
      when: 'Around Oct 28',
      note: "Last season's first frost came on Oct 28, 2025",
      at: Date.parse('2026-10-28T12:00:00Z'),
    })
  })

  it('says not yet once that day has gone by with no frost, and nothing once a frost was measured', () => {
    expect(coming({ ...NONE, last_first_frost: '2025-10-28' }).find(({ kind }) => kind === 'frost')).toMatchObject({
      when: 'Not yet this season',
      at: null,
    })
    expect(coming({ ...NONE, first_frost: '2026-11-02', last_first_frost: '2025-10-28' }).some(({ kind }) => kind === 'frost')).toBe(
      false,
    )
  })

  it('names the plant expected to flower first, as closely as its outlook allows', () => {
    const bloom = coming({ ...NONE, bloom: { name: 'rosemary', on: '2027-06-01', around: 'June 2027' } }).find(
      ({ kind }) => kind === 'bloom',
    )
    expect(bloom).toMatchObject({ when: 'Around June 2027', note: 'Rosemary is expected to flower first' })
  })

  it('lists only the sky while his garden has not loaded', () => {
    expect(coming(undefined).map(({ kind }) => kind)).toEqual(['solstice', 'shower', 'full-moon', 'new-moon'])
  })
})

describe('pastFirsts', () => {
  const [robin] = VISITORS

  it('lists the season and year firsts and this year visitors in the order they came', () => {
    const firsts = pastFirsts(
      {
        ...NONE,
        first_frost: '2026-11-02',
        first_snow: '2026-12-08',
        first_flower: { name: 'basil', on: '2026-05-20' },
        first_harvest: { name: 'tomato', on: '2026-07-04' },
      },
      [
        { ...unseen, kind: robin.key, first_seen_at: '2026-03-10T15:00:00Z' },
        { ...unseen, kind: robin.key, first_seen_at: '2025-03-10T15:00:00Z' },
        { ...unseen, kind: 'no-such-visitor', first_seen_at: '2026-04-01T15:00:00Z' },
        { kind: robin.key, first_seen_at: null, real_count: 1, real_last_seen_on: '2026-02-01', real_photo_url: null },
      ],
      TZ,
      NOW,
    )
    expect(firsts.map(({ title, on, detail }) => [title, on, detail])).toEqual([
      ['First visit', '2026-03-10', robin.name],
      ['First flower', '2026-05-20', 'Basil'],
      ['First harvest', '2026-07-04', 'Tomato'],
      ['First frost of the season', '2026-11-02', null],
      ['First snow of the season', '2026-12-08', null],
    ])
  })

  it('reads a visit on the garden day it happened', () => {
    expect(pastFirsts(NONE, [{ ...unseen, kind: robin.key, first_seen_at: '2027-01-01T03:00:00Z' }], TZ, NOW)).toEqual([
      { kind: 'visitor', title: 'First visit', on: '2026-12-31', detail: robin.name },
    ])
  })

  it('is empty for a garden with nothing recorded yet', () => {
    expect(pastFirsts(undefined, [], TZ, NOW)).toEqual([])
  })
})
