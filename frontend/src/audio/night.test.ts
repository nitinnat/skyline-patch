import { describe, expect, it } from 'vitest'
import { chorus, dolbear } from './night'

describe('night chorus', () => {
  it('chirps at the rate Dolbear published, T = 50 + (N - 40) / 4', () => {
    for (const fahrenheit of [45, 55, 62, 70, 81])
      expect(50 + (dolbear(fahrenheit) - 40) / 4).toBeCloseTo(fahrenheit)
    expect(dolbear(50)).toBe(40)
    expect(dolbear(70)).toBe(120)
  })

  it('plays the snowy tree cricket at the current hour temperature, capped where the rule stops holding', () => {
    expect(chorus('dusk', 8, 70.4, true).snowy).toBe(120)
    expect(chorus('night', 8, 95, true).snowy).toBe(dolbear(86))
    expect(chorus('night', 8, 40, true).snowy).toBe(0)
  })

  it('keeps the crickets and katydids to their months and their temperatures', () => {
    expect(chorus('night', 6, 75, true)).toMatchObject({ snowy: 0, katydids: false })
    expect(chorus('night', 11, 75, true)).toMatchObject({ snowy: 140, katydids: false })
    expect(chorus('night', 9, 66, true).katydids).toBe(true)
    expect(chorus('night', 9, 62, true)).toMatchObject({ snowy: 88, katydids: false })
    expect(chorus('night', 9, null, true)).toMatchObject({ snowy: 0, katydids: false })
  })

  it('is silent by day', () => {
    expect(chorus('day', 8, 80, true)).toEqual({ snowy: 0, katydids: false, owls: [] })
  })

  it('lets the owls call on dry nights, the great horned owl more in mid-winter', () => {
    expect(chorus('dusk', 1, 20, true).owls).toEqual([])
    expect(chorus('night', 1, 20, false).owls).toEqual([])
    expect(chorus('night', 1, 20, true).owls).toEqual([
      { key: 'great_horned_owl', often: 2 },
      { key: 'eastern_screech_owl', often: 1 },
    ])
    expect(chorus('night', 6, 60, true).owls[0].often).toBe(1)
  })
})
