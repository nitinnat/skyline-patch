import { expect, test } from 'vitest'
import type { LogAction } from './api/types'
import { demoGarden } from './test/handlers'
import { careSummary, careWords, dayLabel, grewLine, harvestTally, keysOf, plantNames, STAGE_LABELS, withArticle } from './labels'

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

test.each<[LogAction, string | null, string]>([
  ['watered', null, 'Watered'],
  ['soil_wet', null, 'Soil was still wet'],
  ['sheltered', null, 'Moved to shelter'],
  ['unsheltered', null, 'Brought back out'],
  ['looked_ok', null, 'Looked good'],
  ['looked_off', 'Yellow leaves.', 'Something was off'],
  ['stage_changed', 'growing', 'Stage changed to Growing'],
  ['stage_changed', 'blooming', 'Stage changed to Flowering or fruiting'],
  ['grew', 'blooming', 'Started flowering'],
  ['grew', 'growing', 'Started growing'],
  ['grew', null, 'Grew'],
])('a %s entry with the note %s reads "%s"', (action, note, words) => {
  expect(careWords({ action, note })).toBe(words)
})

test.each([
  ['2026-06-15T13:05:00Z', 'Today'],
  ['2026-06-15T05:00:00Z', 'Today'],
  ['2026-06-15T04:59:59Z', 'Yesterday'],
  ['2026-06-14T05:00:00Z', 'Yesterday'],
  ['2026-06-12T23:40:00Z', 'Friday'],
  ['2026-06-09T12:00:00Z', 'Tuesday'],
  ['2026-06-08T12:00:00Z', '7 days ago'],
  ['2026-05-16T12:00:00Z', '30 days ago'],
])('an entry logged at %s is "%s" on June 15 in Chicago', (at, label) => {
  expect(dayLabel(at, '2026-06-15', 'America/Chicago')).toBe(label)
})

test('the day is counted in the timezone of the garden, not in UTC', () => {
  expect(dayLabel('2026-06-14T23:30:00Z', '2026-06-15', 'Asia/Tokyo')).toBe('Today')
})

test('plant names are joined with commas', () => {
  expect(plantNames(demoGarden.areas[0].pots[1].plants)).toBe('Tomato, Marigold')
  expect(plantNames([])).toBe('')
})

test.each([
  ['Bench', 'a Bench'],
  ['Stepping stone', 'a Stepping stone'],
  ['Urn', 'an Urn'],
  ['iron gate', 'an iron gate'],
])('%s takes the article in "%s"', (name, phrase) => {
  expect(withArticle(name)).toBe(phrase)
})

test('a growth moment names the plant and what it started doing', () => {
  expect(grewLine('Basil', 'blooming')).toBe('Basil started flowering')
  expect(grewLine('Sweet cherry', 'dormant')).toBe('Sweet cherry went dormant')
})

test.each([
  [1, null, '1 harvest'],
  [3, null, '3 harvests'],
  [1, 4, '4 picked, 1 harvest'],
  [4, 26, '26 picked, 4 harvests'],
])('%s harvests with %s counted read "%s", never calling a harvest "picked"', (harvests, picked, tally) => {
  expect(harvestTally(harvests, picked)).toBe(tally)
})
