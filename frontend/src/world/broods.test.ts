import { expect, test } from 'vitest'
import type { Brood } from '../api/types'
import { BROODS, firstRaised, hatching, placeBroods } from './broods'
import { DIETS } from './hosts'
import { VISITORS } from './visitors'

const brood = (id: number, phase: Brood['phase'], more: Partial<Brood> = {}): Brood => ({
  id,
  kind: 'monarch',
  plant_id: 1,
  pot_id: 1,
  laid_on: '2026-07-01',
  phase,
  emerged_on: null,
  ...more,
})

test('every brood is a butterfly with a diet the farm can host', () => {
  for (const key of BROODS) {
    expect(VISITORS.find((one) => one.key === key)?.body).toBe('butterfly')
    expect(DIETS[key]).toBeDefined()
  }
})

test('caterpillars sit up on their plant and chrysalises hang lower; eggs, the emerged and broods off the farm show nothing', () => {
  const tops = new Map([[1, { x: 2, y: 1, z: 3 }]])
  const placed = placeBroods(
    [brood(1, 'egg'), brood(2, 'caterpillar'), brood(3, 'chrysalis'), brood(4, 'emerged'), brood(5, 'caterpillar', { pot_id: 9 })],
    tops,
  )

  expect(placed.map(({ stage }) => stage)).toEqual(['caterpillar', 'chrysalis'])
  const [caterpillar, chrysalis] = placed
  expect(caterpillar.at.y).toBeGreaterThan(chrysalis.at.y)
  expect(Math.hypot(caterpillar.at.x - chrysalis.at.x, caterpillar.at.z - chrysalis.at.z)).toBeGreaterThan(0.1)
  for (const { at } of placed) expect(Math.hypot(at.x - 2, at.z - 3)).toBeCloseTo(0.17)
})

test('a butterfly that came out today or yesterday is let out once', () => {
  const today = new Date(2026, 7, 10, 15)
  const broods = [
    brood(1, 'emerged', { emerged_on: '2026-08-10' }),
    brood(2, 'emerged', { emerged_on: '2026-08-09' }),
    brood(3, 'emerged', { emerged_on: '2026-08-08' }),
    brood(4, 'emerged', { emerged_on: '2026-08-10', pot_id: null }),
    brood(5, 'chrysalis'),
  ]

  expect(hatching(broods, today, new Set()).map(({ id }) => id)).toEqual([1, 2])
  expect(hatching(broods, today, new Set([1])).map(({ id }) => id)).toEqual([2])
})

test('the first day each kind was raised', () => {
  const raised = firstRaised([
    brood(1, 'emerged', { emerged_on: '2026-08-10' }),
    brood(2, 'emerged', { emerged_on: '2026-07-30' }),
    brood(3, 'caterpillar', { kind: 'painted_lady' }),
  ])
  expect([...raised]).toEqual([['monarch', '2026-07-30']])
})
