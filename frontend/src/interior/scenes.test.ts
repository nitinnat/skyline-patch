import { expect, test } from 'vitest'
import { interiorFor, type SceneEvent, type SceneState, sceneStep } from './scenes'

const run = (events: SceneEvent[], from: SceneState = { kind: 'farm' }) => events.reduce(sceneStep, from)

test('walking in fades from the farm to the inside, and walking out fades back', () => {
  expect(run([{ type: 'enter', to: 'cottage' }])).toEqual({ kind: 'entering', to: 'cottage' })
  expect(run([{ type: 'enter', to: 'cottage' }, { type: 'faded' }])).toEqual({ kind: 'inside', at: 'cottage' })
  expect(run([{ type: 'enter', to: 'cottage' }, { type: 'faded' }, { type: 'leave' }])).toEqual({ kind: 'leaving', from: 'cottage' })
  expect(run([{ type: 'enter', to: 'cottage' }, { type: 'faded' }, { type: 'leave' }, { type: 'faded' }])).toEqual({ kind: 'farm' })
})

test.each(['shed', 'shop'] as const)('the %s is walked into and out of the same way', (to) => {
  expect(run([{ type: 'enter', to }, { type: 'faded' }])).toEqual({ kind: 'inside', at: to })
  expect(run([{ type: 'enter', to }, { type: 'faded' }, { type: 'leave' }])).toEqual({ kind: 'leaving', from: to })
  expect(run([{ type: 'enter', to }, { type: 'faded' }, { type: 'leave' }, { type: 'faded' }])).toEqual({ kind: 'farm' })
  expect(sceneStep({ kind: 'inside', at: to }, { type: 'enter', to: 'cottage' })).toEqual({ kind: 'inside', at: to })
})

test('a door is used once at a time: entering again mid-fade or from inside, and leaving the farm, change nothing', () => {
  const entering: SceneState = { kind: 'entering', to: 'cottage' }
  const inside: SceneState = { kind: 'inside', at: 'cottage' }
  const leaving: SceneState = { kind: 'leaving', from: 'cottage' }

  expect(sceneStep(entering, { type: 'enter', to: 'cottage' })).toBe(entering)
  expect(sceneStep(entering, { type: 'leave' })).toBe(entering)
  expect(sceneStep(inside, { type: 'enter', to: 'cottage' })).toBe(inside)
  expect(sceneStep(leaving, { type: 'leave' })).toBe(leaving)
  expect(sceneStep({ kind: 'farm' }, { type: 'leave' })).toEqual({ kind: 'farm' })
  expect(sceneStep(inside, { type: 'faded' })).toBe(inside)
})

test('the cottage, shed and shop doors lead inside; plants and land still open their panels', () => {
  expect(interiorFor({ kind: 'home' })).toBe('cottage')
  expect(interiorFor({ kind: 'shed' })).toBe('shed')
  expect(interiorFor({ kind: 'shop' })).toBe('shop')
  expect(interiorFor({ kind: 'land', key: 'east_meadow' })).toBeNull()
  expect(interiorFor({ kind: 'plant', potId: 1 })).toBeNull()
  expect(interiorFor(null)).toBeNull()
})
