import { expect, test } from 'vitest'
import type { FarmBed } from '../api/types'
import { planting } from '../test/beds'
import { blockOf, IDLE, type Plan, planStep, plantsIn, refusal, spacingLabel } from './squares'

const bed: FarmBed = {
  decoration_id: 1, pot_id: 2, area_id: 3, name: 'Vegetable bed', sun: 'S', w: 4, h: 4, max_w: 4, max_h: 4,
  plantings: [planting(10, 'lettuce', 1, 1)],
}

const run = (...events: Parameters<typeof planStep>[2][]) => events.reduce<Plan>((plan, event) => planStep(bed, plan, event), IDLE)

test('a drag across free squares chooses the block between its ends, whichever way it went', () => {
  const plan = run({ type: 'press', square: { x: 3, y: 3 } }, { type: 'move', square: { x: 2, y: 2 } }, { type: 'release' })

  expect(plan).toEqual({ kind: 'chosen', block: { x: 2, y: 2, w: 2, h: 2 } })
})

test('a tap on a free square chooses that one square', () => {
  expect(run({ type: 'press', square: { x: 0, y: 3 } }, { type: 'release' })).toEqual({
    kind: 'chosen',
    block: { x: 0, y: 3, w: 1, h: 1 },
  })
})

test('a tap on a planted square looks at its planting', () => {
  expect(run({ type: 'press', square: { x: 1, y: 1 } })).toEqual({ kind: 'viewing', plantId: 10 })
})

test('moving without a drag, or letting go when nothing is held, changes nothing', () => {
  expect(run({ type: 'move', square: { x: 2, y: 2 } }, { type: 'release' })).toBe(IDLE)
})

test('a block over a planted square, or the wrong size for a sprawling crop, is refused with the reason', () => {
  expect(refusal(bed, blockOf({ x: 0, y: 0 }, { x: 1, y: 1 }), undefined)).toBe('Some of those squares are already planted.')
  expect(refusal(bed, { x: 0, y: 2, w: 2, h: 2 }, { name: 'Zucchini', span: 3 })).toBe('Each Zucchini needs a block of 3 x 3 squares.')
  expect(refusal(bed, { x: 2, y: 2, w: 2, h: 2 }, { name: 'Radish', span: 1 })).toBeNull()
})

test('the plants a block holds follow square-foot spacing', () => {
  expect(plantsIn({ per_square: 16, span: 1 }, { x: 0, y: 0, w: 2, h: 1 })).toBe(32)
  expect(plantsIn({ per_square: 1, span: 3 }, { x: 0, y: 0, w: 3, h: 3 })).toBe(1)
  expect([spacingLabel({ per_square: 4, span: 1 }), spacingLabel({ per_square: 1, span: 3 })]).toEqual(['4 to a square', '1 to a 3 x 3 block'])
})
