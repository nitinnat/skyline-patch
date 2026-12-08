import { expect, test } from 'vitest'
import { actionOf, capOf, createBindings, DEFAULT_BINDINGS, rebind, unbind } from './bindings'

const bound = (result: ReturnType<typeof rebind>) => {
  if (result.kind !== 'bound') throw new Error(result.reason)
  return result
}

const memory = (saved?: string) => {
  const store = new Map<string, string>(saved === undefined ? [] : [['garden-keys', saved]])
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    length: store.size,
  }
}

test('the defaults walk with WASD and the arrows, act with E, Space or Enter, and close with Esc', () => {
  expect(actionOf(DEFAULT_BINDINGS, 'W')).toBe('up')
  expect(actionOf(DEFAULT_BINDINGS, 'ArrowLeft')).toBe('left')
  expect(actionOf(DEFAULT_BINDINGS, ' ')).toBe('interact')
  expect(actionOf(DEFAULT_BINDINGS, 'Enter')).toBe('interact')
  expect(actionOf(DEFAULT_BINDINGS, 'Escape')).toBe('back')
  expect(actionOf(DEFAULT_BINDINGS, 'q')).toBeUndefined()
})

test('keycaps name keys the way a keyboard prints them', () => {
  expect(['e', ' ', 'ArrowUp', 'Escape', 'Enter'].map(capOf)).toEqual(['E', 'Space', '↑', 'Esc', 'Enter'])
})

test('a free key takes the slot, or fills an empty one', () => {
  expect(bound(rebind(DEFAULT_BINDINGS, 'interact', 0, 'F')).bindings.interact).toEqual(['f', ' ', 'Enter'])
  expect(bound(rebind(DEFAULT_BINDINGS, 'back', 1, 'q')).bindings.back).toEqual(['Escape', 'q'])
})

test("a key another action holds is swapped: that action takes the key it replaces", () => {
  const result = bound(rebind(DEFAULT_BINDINGS, 'interact', 0, 'w'))

  expect(result.bindings.interact).toEqual(['w', ' ', 'Enter'])
  expect(result.bindings.up).toEqual(['e', 'ArrowUp'])
  expect(result.note).toBe('Swapped: Walk up now uses E.')
})

test("a key moved into an empty slot leaves its action, unless it is that action's only key", () => {
  const moved = bound(rebind(DEFAULT_BINDINGS, 'back', 1, 'e'))
  expect(moved.bindings.back).toEqual(['Escape', 'e'])
  expect(moved.bindings.interact).toEqual([' ', 'Enter'])
  expect(moved.note).toBe('E moved from Interact.')

  const lone = { ...DEFAULT_BINDINGS, back: ['Escape'], up: ['w'] }
  expect(rebind(lone, 'back', 1, 'w')).toEqual({
    kind: 'refused',
    reason: 'W is the only key for Walk up. Give Walk up another key first.',
  })
})

test('a key already in the same action trades slots with it', () => {
  expect(bound(rebind(DEFAULT_BINDINGS, 'up', 0, 'ArrowUp')).bindings.up).toEqual(['ArrowUp', 'w'])
  expect(bound(rebind(DEFAULT_BINDINGS, 'up', 0, 'w')).bindings).toBe(DEFAULT_BINDINGS)
})

test('Tab and a modifier on its own are refused', () => {
  expect(rebind(DEFAULT_BINDINGS, 'up', 0, 'Tab').kind).toBe('refused')
  expect(rebind(DEFAULT_BINDINGS, 'up', 0, 'Shift').kind).toBe('refused')
  expect(rebind(DEFAULT_BINDINGS, 'up', 0, 'Meta').kind).toBe('refused')
})

test('a spare key can be cleared, but never the last one', () => {
  expect(unbind(DEFAULT_BINDINGS, 'up', 0)).toEqual({ kind: 'bound', bindings: { ...DEFAULT_BINDINGS, up: ['ArrowUp'] }, note: null })
  expect(unbind(DEFAULT_BINDINGS, 'back', 0).kind).toBe('refused')
})

test('keys are saved on the device, read back on the next visit, and reset to the defaults', () => {
  const storage = memory()
  const keys = createBindings(() => storage)
  let heard = 0
  keys.subscribe(() => heard++)

  keys.set(bound(rebind(keys.get(), 'interact', 0, 'f')).bindings)
  expect(createBindings(() => storage).get().interact).toEqual(['f', ' ', 'Enter'])

  keys.reset()
  expect(createBindings(() => storage).get()).toEqual(DEFAULT_BINDINGS)
  expect(heard).toBe(2)
})

test('a saved table that is broken, doubled up or missing an action falls back to the defaults', () => {
  const read = (saved: string) => createBindings(() => memory(saved)).get()

  expect(read('not json')).toEqual(DEFAULT_BINDINGS)
  expect(read(JSON.stringify({ ...DEFAULT_BINDINGS, back: [] }))).toEqual(DEFAULT_BINDINGS)
  expect(read(JSON.stringify({ ...DEFAULT_BINDINGS, back: ['w'] }))).toEqual(DEFAULT_BINDINGS)
  expect(read(JSON.stringify({ ...DEFAULT_BINDINGS, back: ['Tab'] }))).toEqual(DEFAULT_BINDINGS)
  expect(read(JSON.stringify({ up: ['w'] }))).toEqual(DEFAULT_BINDINGS)
})
