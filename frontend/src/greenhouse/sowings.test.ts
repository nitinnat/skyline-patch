import { expect, test } from 'vitest'
import type { Sowing } from '../api/types'
import { demoGreenhouseFarm } from '../test/handlers'
import { freeRun, plantedOutLine, seedlings, sowingLines, whereTo } from './sowings'

const [tray] = demoGreenhouseFarm.greenhouse.trays
const [tomato, basil, marigold] = tray.sowings
const day = (on: string) => on.slice(5)

test('the most one sowing can take is the longest run of empty cells', () => {
  expect(freeRun([], 24)).toBe(24)
  expect(freeRun(tray.sowings, 24)).toBe(8)
  expect(freeRun([{ first_cell: 0, cells: 4 }, { first_cell: 10, cells: 14 }], 24)).toBe(6)
  expect(freeRun([{ first_cell: 0, cells: 24 }], 24)).toBe(0)
})

test('seeds still to come up say when, and only where the catalogue gives a day', () => {
  expect(sowingLines(tomato, '2026-01-15', day)).toEqual({ since: 'Sown today', status: 'Sprouts expected around 01-24' })
  expect(sowingLines(marigold, '2026-01-15', day)).toEqual({ since: 'Sown 01-12', status: 'Waiting for sprouts' })
  expect(sowingLines(tomato, '2026-01-25', day).status).toBe('Waiting for sprouts')
})

test('seedlings that are up say when they will be ready to pot up, and then that they are', () => {
  const untimed: Sowing = { ...basil, ready_on: null }

  expect(sowingLines(basil, '2026-01-15', day).status).toBe('Up, and ready to pot up around 02-10')
  expect(sowingLines(untimed, '2026-01-15', day).status).toBe('Up and growing')
  expect(sowingLines({ ...basil, phase: 'ready' }, '2026-02-10', day).status).toBe('Ready to pot up')
  expect(sowingLines({ ...basil, phase: 'ready' }, '2026-02-10', day, 'plant out').status).toBe('Ready to plant out')
})

test('seedlings are named with their variety first, and counted', () => {
  const cherry = { name: 'Tomato', variety: 'Cherry' }

  expect(seedlings(6, cherry)).toBe('6 cherry tomato seedlings')
  expect(seedlings(1, { name: 'Tomato', variety: null })).toBe('1 tomato seedling')
  expect(whereTo({ ...cherry, cells: 6 })).toBe('Where should the 6 cherry tomato seedlings go?')
  expect(whereTo({ name: 'Basil', variety: null, cells: 1 })).toBe('Where should the basil seedling go?')
  expect(plantedOutLine(cherry, 6, 0, 'Vegetable bed')).toBe('6 cherry tomato seedlings planted out in the Vegetable bed.')
  expect(plantedOutLine(cherry, 4, 2, 'Kitchen bed')).toBe('4 cherry tomato seedlings planted out in the Kitchen bed, 2 still in the tray.')
})
