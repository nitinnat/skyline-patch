import { expect, test } from 'vitest'
import { ACTION_SECONDS } from '../world/heroAnim'
import { demoFarm } from '../test/handlers'
import { act, actionFor, effectAt, heldShelter, nearestFirst, touching, type VisitState } from './visits'

const acting = (kind: VisitState['visit']['kind']): VisitState & { phase: 'acting' } => ({
  visit: { potId: 1, kind },
  phase: 'acting',
  elapsed: 0,
})

const run = (state: VisitState & { phase: 'acting' }, step = 1 / 30) => {
  const landed: number[] = []
  let current: VisitState | null = state
  let t = 0
  while (current?.phase === 'acting') {
    const next = act(current, step)
    t += step
    if (next.land) landed.push(t)
    current = next.state
  }
  return { landed, ended: t }
}

test('watering tips the can and every other quest waves', () => {
  expect(actionFor('water')).toBe('water')
  expect(actionFor('protect')).toBe('wave')
  expect(actionFor('bring_out')).toBe('wave')
  expect(actionFor('look_in')).toBe('wave')
})

test('the splash lands once, part way through the water pose', () => {
  const { landed, ended } = run(acting('water'))
  expect(landed).toHaveLength(1)
  expect(landed[0]).toBeGreaterThan(0.3 * ACTION_SECONDS.water)
  expect(landed[0]).toBeLessThan(0.5 * ACTION_SECONDS.water)
  expect(ended).toBeCloseTo(ACTION_SECONDS.water, 1)
})

test('a cloche change lands once, as the action ends', () => {
  const { landed, ended } = run(acting('protect'))
  expect(landed).toHaveLength(1)
  expect(landed[0]).toBeCloseTo(ended)
  expect(effectAt('bring_out')).toBe(ACTION_SECONDS.wave)
})

test('a pot keeps the cloche it had before the answer until the action lands', () => {
  expect(heldShelter('protect')).toBe(false)
  expect(heldShelter('bring_out')).toBe(true)
  expect(heldShelter('water')).toBeNull()
  expect(heldShelter('look_in')).toBeNull()
})

test('he acts only from a tile touching the pot', () => {
  const pot = { ...demoFarm.pots[0], tiles: [[3, 3], [4, 3]] as [number, number][] }

  expect(touching({ x: 5, y: 3 }, pot)).toEqual({ x: 4, y: 3 })
  expect(touching({ x: 3, y: 2 }, pot)).toEqual({ x: 3, y: 3 })
  expect(touching({ x: 6, y: 3 }, pot)).toBeUndefined()
  expect(touching({ x: 5, y: 4 }, pot)).toBeUndefined()
})

test('a round of visits goes to the nearest pot first, then on from wherever that left him', () => {
  const spots: Record<number, number> = { 1: 9, 2: 2, 3: 5, 4: 12 }
  const routeTo = (from: { x: number }, potId: number) =>
    Array.from({ length: Math.abs(spots[potId] - from.x) }, (_, step) => ({
      x: from.x + Math.sign(spots[potId] - from.x) * (step + 1),
      y: 0,
    }))

  expect(nearestFirst([1, 2, 3, 4], { x: 4, y: 0 }, routeTo)).toEqual([3, 2, 1, 4])
})

test('a tie goes to the lower pot id, and pots he cannot reach come last', () => {
  const routeTo = (_from: unknown, potId: number) => (potId === 4 ? null : [{ x: 1, y: 0 }])

  expect(nearestFirst([4, 3, 1, 2], { x: 0, y: 0 }, routeTo)).toEqual([1, 2, 3, 4])
})
