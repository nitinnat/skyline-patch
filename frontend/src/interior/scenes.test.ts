import { expect, test } from 'vitest'
import { interiorFor, type SceneEvent, type SceneState, sceneStep } from './scenes'

const run = (events: SceneEvent[], from: SceneState = { kind: 'farm' }) => events.reduce(sceneStep, from)

test('walking in fades from the farm to the inside, and walking out fades back', () => {
  expect(run([{ type: 'enter', to: 'cottage' }])).toEqual({ kind: 'entering', to: 'cottage' })
  expect(run([{ type: 'enter', to: 'cottage' }, { type: 'faded' }])).toEqual({ kind: 'inside', at: 'cottage' })
  expect(run([{ type: 'enter', to: 'cottage' }, { type: 'faded' }, { type: 'leave' }])).toEqual({ kind: 'leaving', from: 'cottage' })
  expect(run([{ type: 'enter', to: 'cottage' }, { type: 'faded' }, { type: 'leave' }, { type: 'faded' }])).toEqual({ kind: 'farm' })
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

test('only the cottage door leads inside; the shed, the shop and everything else still open their panels', () => {
  expect(interiorFor({ kind: 'home' })).toBe('cottage')
  expect(interiorFor({ kind: 'shed' })).toBeNull()
  expect(interiorFor({ kind: 'shop' })).toBeNull()
  expect(interiorFor({ kind: 'plant', potId: 1 })).toBeNull()
  expect(interiorFor(null)).toBeNull()
})
