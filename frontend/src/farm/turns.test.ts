import { expect, test } from 'vitest'
import { footprint, middleOf, nextTurn, turned, yawOf } from './turns'

const HAMMOCK = { w: 2, h: 1 }

test('an odd quarter turn swaps width and depth, an even one keeps them', () => {
  expect([0, 1, 2, 3].map((turns) => turned(HAMMOCK, turns))).toEqual([HAMMOCK, { w: 1, h: 2 }, HAMMOCK, { w: 1, h: 2 }])
})

test('a turned footprint grows from the same corner tile', () => {
  expect(footprint(HAMMOCK, { x: 4, y: 6 })).toEqual([
    { x: 4, y: 6 },
    { x: 5, y: 6 },
  ])
  expect(footprint(HAMMOCK, { x: 4, y: 6 }, 1)).toEqual([
    { x: 4, y: 6 },
    { x: 4, y: 7 },
  ])
  expect(footprint({ w: 2, h: 2 }, { x: 1, y: 1 }, 3)).toHaveLength(4)
})

test('the model stands in the middle of its turned footprint, turned clockwise a quarter at a time', () => {
  expect(middleOf(HAMMOCK, { x: 4, y: 6 }, 0)).toEqual({ x: 5, z: 6.5 })
  expect(middleOf(HAMMOCK, { x: 4, y: 6 }, 1)).toEqual({ x: 4.5, z: 7 })
  expect(yawOf(1)).toBeCloseTo(-Math.PI / 2)
  expect(yawOf(0)).toBeCloseTo(0)
})

test('turning goes round four quarters and back to the start', () => {
  expect([0, 1, 2, 3].map(nextTurn)).toEqual([1, 2, 3, 0])
})
