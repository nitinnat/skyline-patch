import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { farmReducer, type FarmAction, type FarmState, startState } from './farmState'
import { owned } from './grid'

const [chosen] = owned(demoFarm)
const SPOT = { x: 12, y: 15 }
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

  expect(placing).toEqual({ mode: { kind: 'place', chosen, turns: 0, step: 'aim' }, overlay: { kind: 'shed' } })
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

test('the cottage door opens the Home tab of the shop', () => {
  expect(run([{ type: 'interact', interaction: { kind: 'home' } }]).overlay).toEqual({ kind: 'shop', tab: 'home' })
})

test('stepping off a door closes the shop or shed, never a sheet', () => {
  const offDoor = { type: 'interact', interaction: null } as const

  expect(run([{ type: 'interact', interaction: { kind: 'shop' } }, offDoor]).overlay).toEqual({ kind: 'none' })
  expect(run([{ type: 'interact', interaction: { kind: 'home' } }, offDoor]).overlay).toEqual({ kind: 'none' })
  expect(run([{ type: 'open', overlay: { kind: 'pot', id: 4 } }, offDoor]).overlay).toEqual({ kind: 'pot', id: 4 })
  expect(run([{ type: 'open', overlay: { kind: 'weather' } }, offDoor]).overlay).toEqual({ kind: 'weather' })
})

test('while arranging only the weather sheet and the album open, and doors announce nothing', () => {
  const editing = startState(true)

  expect(run([{ type: 'open', overlay: { kind: 'pot', id: 4 } }], editing)).toBe(editing)
  expect(run([{ type: 'interact', interaction: { kind: 'shed' } }], editing)).toBe(editing)
  expect(run([{ type: 'open', overlay: { kind: 'weather' } }], editing).overlay).toEqual({ kind: 'weather' })
  expect(run([{ type: 'open', overlay: { kind: 'album', tab: 'level' } }], editing).overlay).toEqual({ kind: 'album', tab: 'level' })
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
  const saving = run([{ type: 'place', chosen }, { type: 'save', at: SPOT }])

  expect(farmReducer(saving, { type: 'placed', chosen: other })).toBe(saving)
  expect(farmReducer(saving, { type: 'placed', chosen }).mode).toEqual({ kind: 'play' })
})

test('a purchase lifts the item off the shop, and it is aimed once the shop has gone', () => {
  const lifting = run([{ type: 'open', overlay: { kind: 'shop' } }, { type: 'bought', chosen }])

  expect(lifting).toEqual({ mode: { kind: 'place', chosen, turns: 0, step: 'lift' }, overlay: { kind: 'shop' } })
  expect(run([{ type: 'interact', interaction: { kind: 'shed' } }], lifting)).toBe(lifting)
  expect(run([{ type: 'close', kind: 'shop' }], lifting)).toEqual({
    mode: { kind: 'place', chosen, turns: 0, step: 'aim' },
    overlay: { kind: 'none' },
  })
})

test('a purchase outside the shop, or while arranging, starts no placement', () => {
  expect(run([{ type: 'bought', chosen }]).mode).toEqual({ kind: 'play' })
  expect(run([{ type: 'bought', chosen }], startState(true)).mode).toEqual({ kind: 'edit' })
})

test('buy, aim, save and place: the spot is held while it saves and the farm plays on after', () => {
  const saving = run([
    { type: 'open', overlay: { kind: 'shop' } },
    { type: 'bought', chosen },
    { type: 'close', kind: 'shop' },
    { type: 'save', at: SPOT },
  ])

  expect(saving.mode).toEqual({ kind: 'place', chosen, turns: 0, step: 'save', at: SPOT })
  expect(run([{ type: 'save', at: { x: 1, y: 1 } }], saving)).toBe(saving)
  expect(run([{ type: 'cancel', chosen }], saving)).toBe(saving)
  expect(run([{ type: 'placed', chosen }], saving)).toEqual({ mode: { kind: 'play' }, overlay: { kind: 'none' } })
})

test('a refused spot goes back to aiming', () => {
  const state = run([{ type: 'place', chosen }, { type: 'save', at: SPOT }, { type: 'refused' }])

  expect(state.mode).toEqual({ kind: 'place', chosen, turns: 0, step: 'aim' })
  expect(run([{ type: 'placed', chosen }], state)).toBe(state)
})

test('a placement turns a quarter at a time while it is aimed, never while its spot saves', () => {
  const aiming = run([{ type: 'place', chosen }, { type: 'turn' }, { type: 'turn' }])

  expect(aiming.mode).toEqual({ kind: 'place', chosen, turns: 2, step: 'aim' })
  const saving = run([{ type: 'turn' }, { type: 'turn' }, { type: 'save', at: SPOT }], aiming)
  expect(saving.mode).toEqual({ kind: 'place', chosen, turns: 0, step: 'save', at: SPOT })
  expect(run([{ type: 'turn' }], saving)).toBe(saving)
  expect(run([{ type: 'refused' }], saving).mode).toEqual({ kind: 'place', chosen, turns: 0, step: 'aim' })
  expect(run([{ type: 'turn' }]).mode).toEqual({ kind: 'play' })
})

test('moving a placed decoration starts from the turn it stands at', () => {
  const standing = { ...chosen, decoration: { ...chosen.decoration, turns: 3 } }

  expect(run([{ type: 'place', chosen: standing }]).mode).toMatchObject({ turns: 3, step: 'aim' })
})

test('keeping a bought item for later ends the placement and leaves it in the shed', () => {
  const state = run([
    { type: 'open', overlay: { kind: 'shop' } },
    { type: 'bought', chosen },
    { type: 'close', kind: 'shop' },
    { type: 'cancel', chosen },
  ])

  expect(state).toEqual({ mode: { kind: 'play' }, overlay: { kind: 'none' } })
})

test('standing at a stake opens its land, and walking off closes it', () => {
  const opened = run([{ type: 'interact', interaction: { kind: 'land', key: 'east_meadow' } }])

  expect(opened.overlay).toEqual({ kind: 'land', key: 'east_meadow' })
  expect(farmReducer(opened, { type: 'interact', interaction: null }).overlay).toEqual({ kind: 'none' })
})
