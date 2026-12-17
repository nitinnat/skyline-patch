import { expect, test } from 'vitest'
import { pencil } from './pencil'

test('a plate becomes graphite on opaque paper, its outline drawn darker than the paper around it', () => {
  const size = 8
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 2; y < 6; y++)
    for (let x = 2; x < 6; x++) pixels.set([200, 40, 40, 255], (y * size + x) * 4)

  pencil(pixels, size, size)

  const at = (x: number, y: number) => [...pixels.slice((y * size + x) * 4, (y * size + x) * 4 + 4)]
  const [paper] = at(0, 0)
  const [edge] = at(2, 3)
  expect(at(0, 0)[3]).toBe(255)
  expect(paper).toBeGreaterThan(240)
  expect(edge).toBeLessThan(paper - 80)
  const grey = at(2, 3)
  expect(Math.max(...grey.slice(0, 3)) - Math.min(...grey.slice(0, 3))).toBeLessThan(25)
})
