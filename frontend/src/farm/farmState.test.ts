import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { farmReducer, type FarmAction, type FarmState, startState } from './farmState'
import { owned } from './grid'

const [chosen] = owned(demoFarm)
const run = (actions: FarmAction[], from: FarmState = startState(false)) => actions.reduce(farmReducer, from)

test('Arrange during a placement drops it, and Done does not bring it back', () => {
  const state = run([
    { type: 'open', overlay: { kind: 'shed' } },
    { type: 'place', chosen },
    { type: 'edit' },
    { type: 'play' },
  ])

  expect(state).toEqual({ mode: { kind: 'play' }, overlay: { kind: 'none' } })
})

test('a placement hides the shed until it ends, then the shed is back', () => {
  const placing = run([{ type: 'open', overlay: { kind: 'shed' } }, { type: 'place', chosen }])

  expect(placing).toEqual({ mode: { kind: 'place', chosen }, overlay: { kind: 'shed' } })
  expect(farmReducer(placing, { type: 'play' })).toEqual({ mode: { kind: 'play' }, overlay: { kind: 'shed' } })
})

test('opening the shop from the dock cancels a placement', () => {
  const state = run([{ type: 'place', chosen }, { type: 'open', overlay: { kind: 'shop' } }])

  expect(state).toEqual({ mode: { kind: 'play' }, overlay: { kind: 'shop' } })
})

test('only one panel or sheet is open at a time', () => {
  const state = run([
    { type: 'open', overlay: { kind: 'shop' } },
    { type: 'open', overlay: { kind: 'pot', id: 4 } },
  ])

  expect(state.overlay).toEqual({ kind: 'pot', id: 4 })
})

test('stepping off a door closes the shop or shed, never a sheet', () => {
  const offDoor = { type: 'interact', interaction: null } as const

  expect(run([{ type: 'interact', interaction: { kind: 'shop' } }, offDoor]).overlay).toEqual({ kind: 'none' })
  expect(run([{ type: 'open', overlay: { kind: 'pot', id: 4 } }, offDoor]).overlay).toEqual({ kind: 'pot', id: 4 })
  expect(run([{ type: 'open', overlay: { kind: 'weather' } }, offDoor]).overlay).toEqual({ kind: 'weather' })
})

test('while arranging only the weather and level sheets open, and doors announce nothing', () => {
  const editing = startState(true)

  expect(run([{ type: 'open', overlay: { kind: 'pot', id: 4 } }], editing)).toBe(editing)
  expect(run([{ type: 'interact', interaction: { kind: 'shed' } }], editing)).toBe(editing)
  expect(run([{ type: 'open', overlay: { kind: 'weather' } }], editing).overlay).toEqual({ kind: 'weather' })
  expect(run([{ type: 'open', overlay: { kind: 'level' } }], editing).overlay).toEqual({ kind: 'level' })
})

test('a sheet that finishes closing after another has opened leaves the new one alone', () => {
  const state = run([
    { type: 'open', overlay: { kind: 'today' } },
    { type: 'open', overlay: { kind: 'pot', id: 4 } },
    { type: 'close', kind: 'today' },
  ])

  expect(state.overlay).toEqual({ kind: 'pot', id: 4 })
})

test('a placement that finishes after Arrange began leaves Arrange alone', () => {
  const arranging = run([{ type: 'place', chosen }, { type: 'edit' }])

  expect(farmReducer(arranging, { type: 'placed', chosen })).toBe(arranging)
})

test('only the placement in progress can end place mode', () => {
  const [, other] = owned(demoFarm)
  const placing = run([{ type: 'place', chosen }])

  expect(farmReducer(placing, { type: 'placed', chosen: other })).toBe(placing)
  expect(farmReducer(placing, { type: 'placed', chosen }).mode).toEqual({ kind: 'play' })
})
