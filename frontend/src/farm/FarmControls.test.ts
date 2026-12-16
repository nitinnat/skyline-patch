import { expect, test } from 'vitest'
import { headerEnd } from './FarmControls'

const header = (...boxes: [number, number, number, number][]) => {
  const node = document.createElement('header')
  for (const [x, y, width, height] of boxes) {
    const button = document.createElement('button')
    button.getBoundingClientRect = () => new DOMRect(x, y, width, height)
    node.append(button)
  }
  return node
}
const PLACE: [number, number, number, number] = [12, 12, 202, 52]

test('on a laptop the map controls stop below the sound button, whatever hangs lower on the left', () => {
  expect(headerEnd(header(PLACE, [20, 72, 100, 30], [1057, 12, 44, 44], [1109, 12, 98, 44], [1216, 12, 44, 44]))).toBe(56)
})

test('on a phone they stop below the sound button under the coins, beside a yard switch that ends short of them', () => {
  const yards: [number, number, number, number][] = [[18, 120, 104, 44], [126, 120, 110, 44]]
  expect(headerEnd(header(PLACE, [229, 12, 44, 44], [279, 12, 99, 44], [334, 64, 44, 44], ...yards))).toBe(108)
  expect(headerEnd(header(PLACE, [279, 12, 99, 44], [334, 64, 44, 44], ...yards, [240, 120, 120, 44]))).toBe(164)
})
