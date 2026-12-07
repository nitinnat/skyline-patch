import { expect, test } from 'vitest'
import { distant, DISTANT_ERROR } from './distant'
import { groundAt } from './follow'

// How wide one pixel of a canvas `height` tall is on the nearest ground the view shows, along its bottom edge.
const pixelAtBottom = (distance: number, height: number) => {
  const [left, right] = [-1, 1].map((x) => groundAt({ x: 0, z: 0 }, distance, 1, [x, -1]))
  return left && right ? (right.x - left.x) / height : Infinity
}

test.each([
  ['the laptop farthest zoom', 57, 900, true],
  ['the laptop whole farm', 61, 900, true],
  ['the phone farthest zoom', 77, 844, true],
  ['the laptop opening view', 20, 900, false],
  ['the phone opening view', 36, 844, false],
  ['the laptop farthest zoom on a canvas twice as tall', 57, 1800, false],
])('%s is distant: %s', (_, distance, height, far) => {
  expect(distant(distance, height)).toBe(far)
})

test('a distant view sees the slimming error as under a quarter of a pixel even at its nearest ground', () => {
  for (const height of [600, 844, 900, 1200])
    for (let distance = 5; distance < 120; distance += 0.5)
      if (distant(distance, height)) expect(DISTANT_ERROR).toBeLessThanOrEqual(pixelAtBottom(distance, height) / 4 + 1e-9)
})
