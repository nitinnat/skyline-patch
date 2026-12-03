import { expect, test } from 'vitest'
import { demoGarden } from './test/handlers'
import { careSummary, keysOf, STAGE_LABELS } from './labels'

const [{ profile }] = demoGarden.areas[0].pots[0].plants

test.each([
  [3, 'Water about every 3 days.'],
  [1, 'Water about every 1 day.'],
  [2.5, 'Water about every 2.5 days.'],
])('a watering interval of %s reads "%s"', (water_interval_days, sentence) => {
  expect(careSummary({ ...profile, water_interval_days })).toBe(
    `${sentence} Happy between 50°F and 95°F. Shelter above 35 mph wind.`,
  )
})

test('the stages are listed from seedling to dormant', () => {
  expect(keysOf(STAGE_LABELS).map((stage) => STAGE_LABELS[stage])).toEqual([
    'Seedling',
    'Growing',
    'Flowering or fruiting',
    'Dormant',
  ])
})
