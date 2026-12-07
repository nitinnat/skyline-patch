import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { plantedBeds, planting } from '../test/beds'
import { cropSpots, plantedSquares } from './layout'

const inside = (spot: { x: number; z: number }, x: number, y: number, w: number, h: number) =>
  spot.x > x && spot.x < x + w && spot.z > y && spot.z < y + h

test('sixteen radishes stand in four rows of four inside their square', () => {
  const spots = cropSpots(planting(1, 'radish', 2, 1))

  expect(spots).toHaveLength(16)
  expect(spots.every((spot) => inside(spot, 2, 1, 1, 1) && spot.room === 0.25)).toBe(true)
  expect(new Set(spots.map(({ x }) => Math.round((x - 2) * 8))).size).toBe(4)
})

test('a planting over two squares fills both, square by square', () => {
  const spots = cropSpots(planting(1, 'lettuce', 0, 0, 2, 1))

  expect(spots).toHaveLength(8)
  expect(spots.filter((spot) => inside(spot, 0, 0, 1, 1))).toHaveLength(4)
  expect(spots.filter((spot) => inside(spot, 1, 0, 1, 1))).toHaveLength(4)
})

test('one tomato stands in the middle of its square, a little off true like one planted by hand', () => {
  const [spot] = cropSpots(planting(7, 'tomato', 1, 1))

  expect(spot.room).toBe(1)
  expect(Math.abs(spot.x - 1.5)).toBeLessThan(0.1)
  expect(Math.abs(spot.z - 1.5)).toBeLessThan(0.1)
})

test('a sprawling squash takes the middle of each 3x3 block', () => {
  const spots = cropSpots(planting(3, 'zucchini', 0, 0, 3, 6))

  expect(spots.map(({ x, z, room }) => [x, z, room])).toEqual([[1.5, 1.5, 3], [1.5, 4.5, 3]])
})

test.each([
  [6, 4, 4],
  [4, 3, 3],
  [2, 2, 2],
  [3, 2, 2],
  [5, 3, 3],
  [1, 3, 1],
  [2, 4, 1],
  [3, 1, 4],
  [7, 4, 2],
])('%i seedlings planted out over a %ix%i block each stand in the middle of a square of their own, inside the block', (count, w, h) => {
  const spots = cropSpots({ ...planting(4, 'tomato', 2, 1, w, h), count })
  const squares = spots.map(({ x, z }) => `${x - 0.5},${z - 0.5}`)

  expect(spots).toHaveLength(count)
  expect(spots.every((spot) => inside(spot, 2, 1, w, h) && Number.isInteger(spot.x - 0.5) && Number.isInteger(spot.z - 0.5))).toBe(true)
  expect(new Set(squares).size).toBe(count)
  expect(spots.every(({ room }) => room >= 1)).toBe(true)
})

test('four seedlings over a 4x2 block stand in two even rows of two', () => {
  const spots = cropSpots({ ...planting(4, 'tomato', 0, 0, 4, 2), count: 4 })

  expect(spots.map(({ x, z }) => [x, z])).toEqual([[1.5, 0.5], [3.5, 0.5], [1.5, 1.5], [3.5, 1.5]])
})

test('the same planting always lays out the same way', () => {
  expect(cropSpots(planting(5, 'carrot', 0, 0))).toEqual(cropSpots(planting(5, 'carrot', 0, 0)))
})

test('the planted squares of a bed are every square its plantings cover', () => {
  const [, small] = plantedBeds(demoFarm).beds

  expect(plantedSquares(small).size).toBe(16)
  expect(plantedSquares({ ...small, plantings: [planting(1, 'radish', 1, 2, 2, 1)] })).toEqual(new Set(['1,2', '2,2']))
})
