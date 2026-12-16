import { expect, test } from 'vitest'
import { demoFarm } from '../test/handlers'
import { farmReducer, type FarmAction, type FarmState, startState } from './farmState'
import { owned } from './grid'

const [chosen] = owned(demoFarm)
const SPOT = { x: 12, y: 15 }
const { id } = chosen.decoration
const place = { type: 'start', id, turns: 0 } as const
const aim = { type: 'aim', at: SPOT, fits: true } as const
const PLAY = { kind: 'idle' }
const run = (actions: FarmAction[], from: FarmState = startState(false)) => actions.reduce(farmReducer, from)

test('Arrange during a placement drops it, and Done does not bring it back', () => {
  const state = run([
    { type: 'open', overlay: { kind: 'shed' } },
    place,
    { type: 'edit' },
    { type: 'play' },
  ])

  expect(state).toEqual({ mode: PLAY, overlay: { kind: 'none' } })
})

test('a placement hides the shed until it ends, then the shed is back', () => {
  const placing = run([{ type: 'open', overlay: { kind: 'shed' } }, place])

  expect(placing).toEqual({ mode: { kind: 'aim', id, turns: 0, at: null, fits: false, none: false, back: false }, overlay: { kind: 'shed' } })
  expect(farmReducer(placing, { type: 'play' })).toEqual({ mode: PLAY, overlay: { kind: 'shed' } })
})

test('opening the shop from the dock cancels a placement', () => {
  const state = run([place, { type: 'open', overlay: { kind: 'shop' } }])

  expect(state).toEqual({ mode: PLAY, overlay: { kind: 'shop' } })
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

test('the almanac on the window seat opens the Almanac tab of the album', () => {
  expect(run([{ type: 'interact', interaction: { kind: 'almanac' } }]).overlay).toEqual({ kind: 'album', tab: 'almanac' })
})

test('the sketchbook on the window seat opens the book, and stepping away closes it', () => {
  const open = run([{ type: 'interact', interaction: { kind: 'sketchbook' } }])

  expect(open.overlay).toEqual({ kind: 'sketchbook' })
  expect(farmReducer(open, { type: 'interact', interaction: null }).overlay).toEqual({ kind: 'none' })
})

test('the seed tin on the bookshelf opens the tin, and stepping away closes it', () => {
  const open = run([{ type: 'interact', interaction: { kind: 'seedTin' } }])

  expect(open.overlay).toEqual({ kind: 'seedTin' })
  expect(farmReducer(open, { type: 'interact', interaction: null }).overlay).toEqual({ kind: 'none' })
})

test('stepping off a door closes the shop or shed, never a sheet', () => {
  const offDoor = { type: 'interact', interaction: null } as const

  expect(run([{ type: 'interact', interaction: { kind: 'shop' } }, offDoor]).overlay).toEqual({ kind: 'none' })
  expect(run([{ type: 'interact', interaction: { kind: 'home' } }, offDoor]).overlay).toEqual({ kind: 'none' })
  expect(run([{ type: 'interact', interaction: { kind: 'larder' } }]).overlay).toEqual({ kind: 'larder' })
  expect(run([{ type: 'interact', interaction: { kind: 'larder' } }, offDoor]).overlay).toEqual({ kind: 'none' })
  expect(run([{ type: 'interact', interaction: { kind: 'hive' } }, offDoor]).overlay).toEqual({ kind: 'hive' })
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
  const arranging = run([place, { type: 'edit' }])

  expect(farmReducer(arranging, { type: 'placed' })).toBe(arranging)
})

test('a purchase lifts the item off the shop, and it is aimed once the shop has gone', () => {
  const lifting = run([{ type: 'open', overlay: { kind: 'shop' } }, { type: 'bought', chosen }])

  expect(lifting).toEqual({ mode: { kind: 'lift', id, turns: 0 }, overlay: { kind: 'shop' } })
  expect(run([{ type: 'interact', interaction: { kind: 'shed' } }], lifting)).toBe(lifting)
  expect(run([{ type: 'close', kind: 'shop' }], lifting)).toEqual({
    mode: { kind: 'aim', id, turns: 0, at: null, fits: false, none: false, back: false },
    overlay: { kind: 'none' },
  })
})

test('a purchase outside the shop, or while arranging, starts no placement', () => {
  expect(run([{ type: 'bought', chosen }]).mode).toEqual(PLAY)
  expect(run([{ type: 'bought', chosen }], startState(true)).mode).toEqual({ kind: 'arranging', picked: null })
})

test('buy, aim, save and place: the spot is held while it saves and the farm plays on after', () => {
  const saving = run([
    { type: 'open', overlay: { kind: 'shop' } },
    { type: 'bought', chosen },
    { type: 'close', kind: 'shop' },
    aim,
    { type: 'place' },
  ])

  expect(saving.mode).toEqual({ kind: 'save', id, turns: 0, at: SPOT, back: false })
  expect(run([{ type: 'aim', at: { x: 1, y: 1 }, fits: true }], saving)).toBe(saving)
  expect(run([{ type: 'cancel' }], saving)).toBe(saving)
  expect(run([{ type: 'placed' }], saving)).toEqual({ mode: PLAY, overlay: { kind: 'none' } })
})

test('a refused spot goes back to aiming', () => {
  const state = run([place, aim, { type: 'place' }, { type: 'refused' }])

  expect(state.mode).toEqual({ kind: 'aim', id, turns: 0, at: SPOT, fits: true, none: false, back: false })
  expect(run([{ type: 'placed' }], state)).toBe(state)
})

test('a placement turns a quarter at a time while it is aimed, never while its spot saves', () => {
  const aiming = run([place, { type: 'turn' }, { type: 'turn' }])

  expect(aiming.mode).toMatchObject({ kind: 'aim', turns: 2 })
  const saving = run([{ type: 'turn' }, { type: 'turn' }, aim, { type: 'place' }], aiming)
  expect(saving.mode).toEqual({ kind: 'save', id, turns: 0, at: SPOT, back: false })
  expect(run([{ type: 'turn' }], saving)).toBe(saving)
  expect(run([{ type: 'refused' }], saving).mode).toMatchObject({ kind: 'aim', turns: 0 })
  expect(run([{ type: 'turn' }]).mode).toEqual(PLAY)
})

test('a move picked in Arrange or a stored piece brought out there comes back to Arrange with it picked', () => {
  const arranging = run([{ type: 'pick', id }], startState(true))
  const moving = run([{ type: 'start', id, turns: 3 }], arranging)

  expect(moving.mode).toMatchObject({ kind: 'aim', turns: 3, back: true })
  expect(run([aim, { type: 'place' }, { type: 'placed' }], moving).mode).toEqual({ kind: 'arranging', picked: id })
  expect(run([{ type: 'cancel' }], moving).mode).toEqual({ kind: 'arranging', picked: id })
})

test('keeping a bought item for later ends the placement and leaves it in the shed', () => {
  const state = run([
    { type: 'open', overlay: { kind: 'shop' } },
    { type: 'bought', chosen },
    { type: 'close', kind: 'shop' },
    { type: 'cancel' },
  ])

  expect(state).toEqual({ mode: PLAY, overlay: { kind: 'none' } })
})

test('standing at a stake opens its land, and walking off closes it', () => {
  const opened = run([{ type: 'interact', interaction: { kind: 'land', key: 'east_meadow' } }])

  expect(opened.overlay).toEqual({ kind: 'land', key: 'east_meadow' })
  expect(farmReducer(opened, { type: 'interact', interaction: null }).overlay).toEqual({ kind: 'none' })
})
