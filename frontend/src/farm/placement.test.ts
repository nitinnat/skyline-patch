import { expect, test } from 'vitest'
import { IDLE, type Placement, placementStep, type PlacementEvent, placingOf, startSpot } from './placement'

type At = { x: number; y: number }
const run = (events: PlacementEvent<At>[], from: Placement<At> = IDLE) => events.reduce(placementStep<At>, from)
const AT = { x: 3, y: 4 }

test('a piece placed from play starts aiming with no spot, and a tap or drag moves the spot', () => {
  expect(run([{ type: 'start', id: 7, turns: 1 }])).toEqual({ kind: 'aim', id: 7, turns: 1, at: null, fits: false, none: false, back: false })
  expect(run([{ type: 'start', id: 7, turns: 1 }, { type: 'aim', at: AT, fits: true }])).toMatchObject({ at: AT, fits: true })
})

test('nowhere to go is said only once the scene has looked, not while it is still finding a spot', () => {
  const started = run([{ type: 'start', id: 7, turns: 0 }])
  expect(started).toMatchObject({ at: null, none: false })
  const nowhere = placementStep(started, { type: 'aim', at: null, fits: false })
  expect(nowhere).toMatchObject({ at: null, none: true })
  expect(placementStep(nowhere, { type: 'aim', at: AT, fits: true })).toMatchObject({ at: AT, none: false })
})

test('only Place saves, and only on a spot that fits', () => {
  const aimed = run([{ type: 'start', id: 7, turns: 0 }, { type: 'aim', at: AT, fits: false }])
  expect(placementStep(aimed, { type: 'place' })).toBe(aimed)
  const fitting = placementStep(aimed, { type: 'aim', at: AT, fits: true })
  expect(placementStep(fitting, { type: 'place' })).toEqual({ kind: 'save', id: 7, turns: 0, at: AT, back: false })
})

test('a spot cannot move or turn while it saves, and a refusal aims again from the same spot', () => {
  const saving = run([{ type: 'start', id: 7, turns: 0 }, { type: 'aim', at: AT, fits: true }, { type: 'place' }])
  expect(placementStep(saving, { type: 'aim', at: { x: 0, y: 0 }, fits: true })).toBe(saving)
  expect(placementStep(saving, { type: 'turn' })).toBe(saving)
  expect(placementStep(saving, { type: 'cancel' })).toBe(saving)
  expect(placementStep(saving, { type: 'refused' })).toEqual({ kind: 'aim', id: 7, turns: 0, at: AT, fits: true, none: false, back: false })
})

test('Turn turns a quarter at a time while aiming', () => {
  const aimed = run([{ type: 'start', id: 7, turns: 3 }, { type: 'turn' }])
  expect(aimed).toMatchObject({ turns: 0 })
})

test('a placement from play ends in play, saved or cancelled', () => {
  expect(run([{ type: 'start', id: 7, turns: 0 }, { type: 'aim', at: AT, fits: true }, { type: 'place' }, { type: 'placed' }])).toBe(IDLE)
  expect(run([{ type: 'start', id: 7, turns: 0 }, { type: 'cancel' }])).toBe(IDLE)
})

test('a move started while arranging comes back to arranging with the piece still picked', () => {
  const arranging = run([{ type: 'arrange' }, { type: 'pick', id: 7 }])
  expect(arranging).toEqual({ kind: 'arranging', picked: 7 })
  const moving = placementStep(arranging, { type: 'start', id: 7, turns: 0 })
  expect(moving).toMatchObject({ kind: 'aim', back: true })
  expect(placementStep(moving, { type: 'cancel' })).toEqual({ kind: 'arranging', picked: 7 })
  expect(run([{ type: 'aim', at: AT, fits: true }, { type: 'place' }, { type: 'placed' }], moving)).toEqual({ kind: 'arranging', picked: 7 })
})

test('a bought piece lifts off the shop before it can be aimed', () => {
  const lifting = run([{ type: 'start', id: 7, turns: 0, lift: true }])
  expect(lifting).toEqual({ kind: 'lift', id: 7, turns: 0 })
  expect(placementStep(lifting, { type: 'aim', at: AT, fits: true })).toBe(lifting)
  expect(placementStep(lifting, { type: 'lifted' })).toMatchObject({ kind: 'aim', id: 7, back: false })
})

test('a piece lifts off the shop from play only, so none taken up while arranging forgets to come back to arranging', () => {
  const arranging = run([{ type: 'arrange' }, { type: 'pick', id: 7 }])
  expect(placementStep(arranging, { type: 'start', id: 7, turns: 0, lift: true })).toBe(arranging)
  const moving = placementStep(arranging, { type: 'start', id: 7, turns: 0 })
  expect(placementStep(moving, { type: 'start', id: 8, turns: 0, lift: true })).toBe(moving)
})

test('picking and Done belong to arranging; Arrange starts from play only', () => {
  expect(placementStep(IDLE, { type: 'pick', id: 3 })).toBe(IDLE)
  expect(run([{ type: 'arrange' }, { type: 'done' }])).toBe(IDLE)
  const aiming = run([{ type: 'start', id: 7, turns: 0 }])
  expect(placementStep(aiming, { type: 'arrange' })).toBe(aiming)
  expect(placementStep(aiming, { type: 'done' })).toBe(aiming)
})

test('a new piece cannot start while one saves', () => {
  const saving = run([{ type: 'start', id: 7, turns: 0 }, { type: 'aim', at: AT, fits: true }, { type: 'place' }])
  expect(placementStep(saving, { type: 'start', id: 8, turns: 0 })).toBe(saving)
})

test('placingOf names the piece being placed and the spot it is held at while saving', () => {
  expect(placingOf(IDLE)).toBeNull()
  expect(placingOf({ kind: 'arranging', picked: 2 })).toBeNull()
  expect(placingOf(run([{ type: 'start', id: 7, turns: 2 }]))).toEqual({ id: 7, turns: 2, at: null })
  expect(placingOf(run([{ type: 'start', id: 7, turns: 2 }, { type: 'aim', at: AT, fits: true }, { type: 'place' }]))).toEqual({ id: 7, turns: 2, at: AT })
})

const tile = (spot: At) => [spot]
const wide = (spot: At) => [spot, { x: spot.x + 1, y: spot.y }]

test('a preview starts on the free spot nearest the middle of the view', () => {
  const free = [{ x: 0, y: 0 }, { x: 5, y: 5 }, { x: 9, y: 1 }]
  expect(startSpot(free, tile, { x: 5.2, y: 5.6 }, { x: 0, y: 9 })).toEqual({ x: 5, y: 5 })
  expect(startSpot([], tile, { x: 0, y: 0 }, { x: 0, y: 0 })).toBeNull()
})

test('a preview never starts where the gardener hides it: under him, behind him or beside his head', () => {
  const hero = { x: 5, y: 5 }
  const free = [{ x: 5, y: 4 }, { x: 4, y: 3 }, { x: 6, y: 5 }, { x: 5, y: 7 }]
  expect(startSpot(free, tile, { x: 5.5, y: 4.5 }, hero)).toEqual({ x: 5, y: 7 })
  expect(startSpot([{ x: 4, y: 4 }, { x: 7, y: 4 }], wide, { x: 5, y: 4.5 }, hero)).toEqual({ x: 7, y: 4 })
  expect(startSpot([{ x: 5, y: 4 }], tile, { x: 0, y: 0 }, hero)).toEqual({ x: 5, y: 4 })
})
