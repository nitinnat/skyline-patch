import { expect, test } from 'vitest'
import type { Meadows } from '../farm/meadowPlot'
import { demoFarm, demoRestoration } from '../test/handlers'
import { gatherAt, meadowInBloom } from './gather'

const meadows = (sown_on: string | null, today: string, future: 'meadow' | 'pond' = 'meadow'): Meadows => ({
  plots: [{ plot_key: 'east_meadow', future, sown_on }],
  region: null,
  natives: demoRestoration.natives,
  pondEdge: [],
  shrubs: [],
  today,
})
const NONE = meadows(null, '2026-07-15')
const IN_MEADOW = { x: 40, y: 10 }

test('a pot is offered for gathering only while a plant in it is blooming', () => {
  const blooming = demoFarm.pots.find(({ plants }) => plants.some(({ stage }) => stage === 'blooming'))
  const leafy = demoFarm.pots.find(({ plants }) => plants.length && plants.every(({ stage }) => stage !== 'blooming'))
  expect(blooming && leafy).toBeTruthy()

  expect(gatherAt(demoFarm, NONE, blooming?.id ?? 0, null)).toEqual({ kind: 'pot', potId: blooming?.id })
  expect(gatherAt(demoFarm, NONE, leafy?.id ?? 0, null)).toBeNull()
})

test('a sown meadow is offered on its own ground while it is up and a native is in flower', () => {
  expect(gatherAt(demoFarm, meadows('2025-04-20', '2026-07-15'), null, IN_MEADOW)).toEqual({ kind: 'plot', key: 'east_meadow' })
  expect(gatherAt(demoFarm, meadows('2025-04-20', '2026-07-15'), null, { x: 5, y: 10 })).toBeNull()
  expect(gatherAt(demoFarm, meadows('2026-07-01', '2026-07-15'), null, IN_MEADOW)).toBeNull()
  expect(gatherAt(demoFarm, meadows('2025-04-20', '2026-07-15', 'pond'), null, IN_MEADOW)).toBeNull()
  expect(gatherAt(demoFarm, NONE, null, IN_MEADOW)).toBeNull()
})

test("a meadow is in bloom in its natives' months only", () => {
  expect(meadowInBloom('2025-04-20', '2026-06-10', demoRestoration)).toBe(true)
  expect(meadowInBloom('2025-04-20', '2026-03-10', demoRestoration)).toBe(false)
  expect(meadowInBloom('2025-04-20', '2026-06-10', { natives: [] })).toBe(false)
})
