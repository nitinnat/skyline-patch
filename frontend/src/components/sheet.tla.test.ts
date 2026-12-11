import { expect, test } from 'vitest'
import { conform, loadGraph } from '../test/tla'
import { SNAPS, type Snap, type SnapAction, snapReducer } from './Sheet'

// specs/sheet/Sheet.tla, replayed against the snap reducer. The spec's points are the three snap points by name.
const POINTS = ['low', 'mid', 'full'] as const
type Point = (typeof POINTS)[number]

type State = { kind: Snap['kind']; at: Point; lifted: boolean; flight: boolean; visits: boolean }

type Action = { type: 'raise' | 'lower' | 'dip' | 'rise' } | { type: 'snap'; to: Point } | { type: 'visits'; pending: boolean }

const snapOf = (point: Point) => SNAPS[POINTS.indexOf(point)]
const named = (snap: number | string | null) => POINTS[SNAPS.findIndex((point) => point === snap)]

const action = (spec: Action): SnapAction => (spec.type === 'snap' ? { type: 'snap', to: snapOf(spec.to) } : spec)

function view(snap: Snap): State {
  const plain = { lifted: false, flight: false, visits: false }
  if (snap.kind === 'resting') return { ...plain, kind: 'resting', at: named(snap.at) }
  if (snap.kind === 'raised') return { ...plain, kind: 'raised', at: named(snap.back) }
  return { kind: 'dipped', at: named(snap.back), lifted: snap.lifted, flight: snap.flight, visits: snap.visits }
}

test('the snap reducer takes every step the spec allows, to the same state, and ignores every step it leaves out', () => {
  const replayed = conform(loadGraph<State, Action>('src/components/sheet.tla.json'), {
    start: (state): Snap => ({ kind: 'resting', at: snapOf(state.at) }),
    step: (snap, spec) => snapReducer(snap, action(spec)),
    view,
  })

  expect(replayed.states).toBe(24)
  expect(replayed.transitions).toBeGreaterThan(150)
  expect(replayed.ignored).toBeGreaterThan(20)
})
