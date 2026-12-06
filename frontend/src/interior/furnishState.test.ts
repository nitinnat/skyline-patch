import { expect, test } from 'vitest'
import { furnishStep, IDLE } from './furnishState'

const spot = { x: 4, y: 2, turns: 1 }

test('a bought piece is aimed, turned, saved and placed, then the page is idle again', () => {
  const aimed = furnishStep(IDLE, { type: 'start', id: 7, turns: 0 })
  const turned = furnishStep(aimed, { type: 'turn' })
  const saving = furnishStep(turned, { type: 'save', at: spot })

  expect(turned).toEqual({ kind: 'aim', id: 7, turns: 1, back: false })
  expect(saving).toEqual({ kind: 'save', id: 7, turns: 1, at: spot, back: false })
  expect(furnishStep(saving, { type: 'turn' })).toBe(saving)
  expect(furnishStep(saving, { type: 'refused' })).toEqual(turned)
  expect(furnishStep(saving, { type: 'placed' })).toEqual(IDLE)
})

test('arranging picks a piece, and a move started there comes back to arranging', () => {
  const arranging = furnishStep(IDLE, { type: 'arrange' })
  const picked = furnishStep(arranging, { type: 'pick', id: 3 })
  const moving = furnishStep(picked, { type: 'start', id: 3, turns: 2 })

  expect(picked).toEqual({ kind: 'arranging', picked: 3 })
  expect(moving).toEqual({ kind: 'aim', id: 3, turns: 2, back: true })
  expect(furnishStep(moving, { type: 'cancel' })).toEqual({ kind: 'arranging', picked: null })
  expect(furnishStep(furnishStep(moving, { type: 'save', at: spot }), { type: 'placed' })).toEqual({ kind: 'arranging', picked: null })
  expect(furnishStep(picked, { type: 'done' })).toEqual(IDLE)
})

test('events that do not fit the moment change nothing', () => {
  expect(furnishStep(IDLE, { type: 'pick', id: 3 })).toBe(IDLE)
  expect(furnishStep(IDLE, { type: 'save', at: spot })).toBe(IDLE)
  expect(furnishStep(IDLE, { type: 'placed' })).toBe(IDLE)
  const aimed = furnishStep(IDLE, { type: 'start', id: 7, turns: 0 })
  expect(furnishStep(aimed, { type: 'arrange' })).toBe(aimed)
  expect(furnishStep(aimed, { type: 'done' })).toBe(aimed)
})
