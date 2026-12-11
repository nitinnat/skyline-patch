import { expect, test } from 'vitest'
import { conform, loadGraph } from '../test/tla'
import { IDLE, type Placement, placementStep, type PlacementEvent } from './placement'

// specs/placement/Placement.tla, replayed against the reducer. The spec writes "no piece" as 0 and "no spot" as
// 'nowhere'.
type Spot = 'a' | 'b'

type State = {
  kind: Placement<Spot>['kind']
  picked: number
  id: number
  turns: number
  at: Spot | 'nowhere'
  fits: boolean
  none: boolean
  back: boolean
}

type Action =
  | { type: 'arrange' | 'done' | 'lifted' | 'turn' | 'place' | 'refused' | 'placed' | 'cancel' }
  | { type: 'pick'; id: number }
  | { type: 'start'; id: number; turns: number; lift: boolean }
  | { type: 'aim'; at: Spot | 'nowhere'; fits: boolean }

function event(spec: Action): PlacementEvent<Spot> {
  if (spec.type === 'pick') return { type: 'pick', id: spec.id || null }
  if (spec.type === 'aim') return { type: 'aim', at: spec.at === 'nowhere' ? null : spec.at, fits: spec.fits }
  return spec
}

const REST: Omit<State, 'kind'> = { picked: 0, id: 0, turns: 0, at: 'nowhere', fits: false, none: false, back: false }

function view(state: Placement<Spot>): State {
  switch (state.kind) {
    case 'idle':
      return { ...REST, kind: 'idle' }
    case 'arranging':
      return { ...REST, kind: 'arranging', picked: state.picked ?? 0 }
    case 'lift':
      return { ...REST, ...state }
    case 'aim':
      return { ...REST, ...state, at: state.at ?? 'nowhere' }
    case 'save':
      return { ...REST, ...state, fits: true }
  }
}

test('the placement reducer takes every step the spec allows, to the same state, and ignores every step it leaves out', () => {
  const replayed = conform(loadGraph<State, Action>('src/farm/placement.tla.json'), {
    start: (): Placement<Spot> => IDLE,
    step: (state, spec) => placementStep(state, event(spec)),
    view,
  })

  expect(replayed.states).toBe(140)
  expect(replayed.transitions).toBeGreaterThan(1500)
  expect(replayed.ignored).toBeGreaterThan(1500)
})
