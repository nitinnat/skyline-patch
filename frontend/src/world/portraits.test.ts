import { expect, test } from 'vitest'
import { plateFill } from './portraits'
import { VISITORS } from './visitors'

test('a plate sizes each bird by its own size, so the largest of its kind fills the most of the plate', () => {
  const birds = VISITORS.filter(({ body }) => body === 'bird')
  const fills = Object.fromEntries(birds.map((bird) => [bird.key, plateFill(bird)]))

  expect(fills.great_horned_owl).toBe(1)
  expect(fills.blue_jay).toBeLessThan(1)
  expect(fills.black_capped_chickadee).toBeLessThan(fills.northern_cardinal)
  expect(new Set(Object.values(fills)).size).toBeGreaterThan(3)
})
