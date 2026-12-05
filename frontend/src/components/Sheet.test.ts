import { expect, test } from 'vitest'
import { SNAPS, type Snap, type SnapAction, snapReducer } from './Sheet'

const run = (actions: SnapAction[], from: Snap = { kind: 'resting', at: SNAPS[1] }) => actions.reduce(snapReducer, from)

test('a dip drops the sheet for a moment and rises back to where the owner left it', () => {
  expect(run([{ type: 'dip' }])).toEqual({ kind: 'dipped', back: SNAPS[1] })
  expect(run([{ type: 'snap', to: 1 }, { type: 'dip' }, { type: 'rise' }])).toEqual({ kind: 'resting', at: 1 })
})

test('a snap by the owner during a dip wins, and the rise that follows changes nothing', () => {
  expect(run([{ type: 'dip' }, { type: 'snap', to: 1 }, { type: 'rise' }])).toEqual({ kind: 'resting', at: 1 })
})

test('the lowest snap point is a resting place of its own', () => {
  expect(run([{ type: 'snap', to: SNAPS[0] }, { type: 'dip' }, { type: 'rise' }])).toEqual({
    kind: 'resting',
    at: SNAPS[0],
  })
})

test('a second reward during a dip does not stack', () => {
  expect(run([{ type: 'dip' }, { type: 'dip' }, { type: 'rise' }])).toEqual({ kind: 'resting', at: SNAPS[1] })
})
