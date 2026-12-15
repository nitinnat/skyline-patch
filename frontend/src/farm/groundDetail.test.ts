import { expect, test, vi } from 'vitest'
import { paintGrassDetail, paintGrassDetailSoon } from './groundDetail'

const SIZE = 256
const texel = (data: Uint8Array, i: number, j: number, c: number) => data[(j * SIZE + i) * 4 + c]

test('the detail is painted the same on every load, small enough for a phone, and leaves the colour under it alone', () => {
  const data = paintGrassDetail()
  const means = [0, 1, 2].map((c) => data.reduce((sum, value, n) => (n % 4 === c ? sum + value : sum), 0) / (SIZE * SIZE))
  const spread = data.reduce((sum, value, n) => (n % 4 === 1 ? sum + (value - means[1]) ** 2 : sum), 0) / (SIZE * SIZE)

  expect(paintGrassDetail()).toEqual(data)
  expect((data.byteLength * 4) / 3).toBeLessThan(1024 * 1024)
  for (const mean of means) expect(Math.abs(mean - 127.5)).toBeLessThan(1.5)
  expect(Math.sqrt(spread)).toBeGreaterThan(10)
})

test('the detail runs on across its own edges, so it tiles without a seam', () => {
  const data = paintGrassDetail()
  const step = (i: number, j: number, next: (i: number, j: number) => [number, number]) =>
    [0, 1, 2].reduce((sum, c) => sum + Math.abs(texel(data, i, j, c) - texel(data, ...next(i, j), c)), 0)
  const across = (i: number) => Array.from({ length: SIZE }, (_, j) => step(i, j, (a, b) => [(a + 1) % SIZE, b]))
  const down = (j: number) => Array.from({ length: SIZE }, (_, i) => step(i, j, (a, b) => [a, (b + 1) % SIZE]))
  const average = (list: number[]) => list.reduce((a, b) => a + b) / list.length
  const inside = average(Array.from({ length: 32 }, (_, k) => [...across(k * 7 + 3), ...down(k * 7 + 3)]).flat())

  expect(average([...across(SIZE - 1), ...down(SIZE - 1)])).toBeLessThan(inside * 1.5)
})

test('the detail paints between tasks without waiting on timers, which a hidden tab holds back', async () => {
  vi.useFakeTimers()
  await expect(paintGrassDetailSoon()).resolves.toBeUndefined()
  vi.useRealTimers()
})
