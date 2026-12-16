import { expect, test } from 'vitest'
import { plantedBeds } from '../test/beds'
import { demoFarm } from '../test/handlers'
import { plannedBed, seasonTitle } from './plan'

test('a season is titled by its year, and one starting in December by both years', () => {
  expect(seasonTitle({ key: '2026-spring', starts: '2026-03-01' })).toBe('Spring 2026')
  expect(seasonTitle({ key: '2026-winter', starts: '2026-12-01' })).toBe('Winter 2026–27')
  expect(seasonTitle({ key: '2026-summer', starts: '2026-12-01' })).toBe('Summer 2026–27')
})

test('a planned bed holds its own items inside its squares as plantings, and nothing it really grows', () => {
  const bed = { ...plantedBeds(demoFarm).beds[1], w: 4, h: 4 }
  const item = { id: 7, season: '2026-spring', decoration_id: bed.decoration_id, catalogue_key: 'carrot', x: 1, y: 0, w: 2, h: 1, count: 32 }
  const planned = plannedBed(bed, [item, { ...item, id: 8, x: 3, w: 2 }, { ...item, id: 9, decoration_id: bed.decoration_id + 1 }])

  expect(planned.plantings).toEqual([{ plant_id: 7, x: 1, y: 0, w: 2, h: 1, count: 32, sown_on: null, planted_out_on: null }])
})
