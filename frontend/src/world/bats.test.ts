import { describe, expect, test } from 'vitest'
import { BAT, batsOut } from './bats'

const MINUTE = 60000
// A June evening, the sun set at 20:30.
const SUNSET = new Date(2026, 5, 16, 20, 30)
const after = (minutes: number, sunset = SUNSET) => new Date(sunset.getTime() + minutes * MINUTE)
const out = (now: Date, temperature: number | null = 70, region: string | null = 'midwest', rain = false, sunset: Date | null = SUNSET) =>
  batsOut(now, sunset, temperature, rain, region)

describe('batsOut', () => {
  test('none by day or in rain', () => {
    expect(out(after(90), 70, 'midwest', false, null)).toEqual([])
    expect(out(after(90), 70, 'midwest', true)).toEqual([])
  })

  test('the big brown bat hunts from 20 minutes after sunset, two in the first two hours and one after them', () => {
    expect(out(after(19))).toEqual([])
    expect(out(after(20))).toEqual([{ key: 'big_brown_bat', count: 2 }])
    expect(out(after(120))[0]).toEqual({ key: 'big_brown_bat', count: 2 })
    expect(out(after(121))[0]).toEqual({ key: 'big_brown_bat', count: 1 })
  })

  test('the red bat comes an hour after sunset', () => {
    expect(out(after(59)).map(({ key }) => key)).toEqual(['big_brown_bat'])
    expect(out(after(60))).toEqual([{ key: 'big_brown_bat', count: 2 }, { key: 'eastern_red_bat', count: 1 }])
  })

  test('the big brown bat stays in below 50 °F or with no temperature known, and flies on a warm winter night', () => {
    expect(out(after(60), 49)).toEqual([{ key: 'eastern_red_bat', count: 1 }])
    expect(out(after(60), null)).toEqual([{ key: 'eastern_red_bat', count: 1 }])
    const january = new Date(2026, 0, 10, 17, 0)
    expect(out(after(30, january), 52, 'northeast', false, january)).toEqual([{ key: 'big_brown_bat', count: 2 }])
    expect(out(after(30, january), 40, 'northeast', false, january)).toEqual([])
  })

  test('the red bat is out from mid-April to the end of October, and only east of the Rockies', () => {
    const on = (month: number, day: number, region: string | null = 'midwest') => {
      const sunset = new Date(2026, month - 1, day, 20, 0)
      return out(after(90, sunset), 40, region, false, sunset).map(({ key }) => key)
    }
    expect(on(4, 14)).toEqual([])
    expect(on(4, 15)).toEqual(['eastern_red_bat'])
    expect(on(10, 31)).toEqual(['eastern_red_bat'])
    expect(on(11, 1)).toEqual([])
    expect(on(7, 1, 'southwest')).toEqual([])
    expect(on(7, 1, null)).toEqual([])
    expect(out(after(90), 70, null).map(({ key }) => key)).toEqual(['big_brown_bat'])
  })

  test('every rule names its source', () => {
    for (const [key, rules] of Object.entries(BAT))
      for (const [name, rule] of Object.entries(rules)) expect(rule.source, `${key} ${name}`).toMatch(/^https:\/\//)
  })
})
