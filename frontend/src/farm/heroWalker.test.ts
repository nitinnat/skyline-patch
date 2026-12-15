import { expect, test } from 'vitest'
import { legStep } from './heroWalker'

const leg = (steps: number) => Array.from({ length: steps }, (_, x) => ({ x, y: 0 }))

test.each([
  [10, 0.2],
  [20, 0.12],
  [30, 0.1],
  [60, 0.08],
  [200, 0.08],
])('a round leg of %i steps is walked at %f s a step', (steps, seconds) => {
  expect(legStep(leg(steps))).toBeCloseTo(seconds)
})
