import { expect, test } from 'vitest'
import { areaLayout } from './layout'

const area = {
  width_ft: 4,
  depth_ft: 2,
  pots: [
    { id: 7, x: 0, y: 0, size: 'M' as const },
    { id: 9, x: 3, y: 1, size: 'L' as const },
  ],
}

test('one cell per square foot, centred on the origin, back row first', () => {
  const { cells } = areaLayout(area)
  expect(cells).toHaveLength(8)
  expect(cells[0]).toMatchObject({ x: 0, y: 0, position: [-1.5, 0, -0.5] })
  expect(cells[7]).toMatchObject({ x: 3, y: 1, position: [1.5, 0, 0.5] })
})

test('cells know which pot stands on them', () => {
  const { cells } = areaLayout(area)
  expect(cells.filter((c) => c.potId !== null).map((c) => c.potId)).toEqual([7, 9])
  expect(cells.find((c) => c.x === 1 && c.y === 0)?.potId).toBeNull()
})

test('pot spots sit at the centre of their cell', () => {
  expect(areaLayout(area).potSpots).toEqual([
    { potId: 7, x: 0, y: 0, size: 'M', position: [-1.5, 0, -0.5] },
    { potId: 9, x: 3, y: 1, size: 'L', position: [1.5, 0, 0.5] },
  ])
})

test('bounds span the whole area', () => {
  expect(areaLayout(area).bounds).toEqual({ width: 4, depth: 2, min: [-2, 0, -1], max: [2, 0, 1], radius: Math.hypot(4, 2) / 2 })
})
