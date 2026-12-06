import { nextTurn } from './turns'

// Placing and arranging pieces, the same outdoors (decorations on tiles) and indoors (furniture on floor and wall
// spots). `lift` while a just-bought piece rises off the shop; `aim` while its preview follows the finger to `at`,
// which `fits` or not; `save` while Place saves that spot. A move started while arranging comes back to arranging.
export type Placement<S> =
  | { kind: 'idle' }
  | { kind: 'arranging'; picked: number | null }
  | { kind: 'lift'; id: number; turns: number }
  | { kind: 'aim'; id: number; turns: number; at: S | null; fits: boolean; back: boolean }
  | { kind: 'save'; id: number; turns: number; at: S; back: boolean }

export type PlacementEvent<S> =
  | { type: 'arrange' }
  | { type: 'done' }
  | { type: 'pick'; id: number | null }
  | { type: 'start'; id: number; turns: number; lift?: boolean }
  | { type: 'lifted' }
  | { type: 'aim'; at: S | null; fits: boolean }
  | { type: 'turn' }
  | { type: 'place' }
  | { type: 'refused' }
  | { type: 'placed' }
  | { type: 'cancel' }

export const IDLE = { kind: 'idle' } as const

const after = <S>(back: boolean, id: number): Placement<S> => (back ? { kind: 'arranging', picked: id } : IDLE)

export function placementStep<S>(state: Placement<S>, event: PlacementEvent<S>): Placement<S> {
  switch (event.type) {
    case 'arrange':
      return state.kind === 'idle' ? { kind: 'arranging', picked: null } : state
    case 'done':
      return state.kind === 'arranging' ? IDLE : state
    case 'pick':
      return state.kind === 'arranging' ? { kind: 'arranging', picked: event.id } : state
    case 'start': {
      if (state.kind === 'save' || state.kind === 'lift') return state
      const { id, turns } = event
      if (event.lift) return { kind: 'lift', id, turns }
      const back = state.kind === 'arranging' || (state.kind === 'aim' && state.back)
      return { kind: 'aim', id, turns, at: null, fits: false, back }
    }
    case 'lifted':
      return state.kind === 'lift' ? { kind: 'aim', id: state.id, turns: state.turns, at: null, fits: false, back: false } : state
    case 'aim':
      return state.kind === 'aim' ? { ...state, at: event.at, fits: event.at !== null && event.fits } : state
    case 'turn':
      return state.kind === 'aim' ? { ...state, turns: nextTurn(state.turns) } : state
    case 'place':
      return state.kind === 'aim' && state.at !== null && state.fits
        ? { kind: 'save', id: state.id, turns: state.turns, at: state.at, back: state.back }
        : state
    case 'refused':
      return state.kind === 'save' ? { ...state, kind: 'aim', fits: true } : state
    case 'placed':
      return state.kind === 'save' ? after(state.back, state.id) : state
    case 'cancel':
      return state.kind === 'aim' ? after(state.back, state.id) : state
  }
}

// The piece a scene shows a preview for, and the spot that preview is held at while it saves.
export function placingOf<S>(state: Placement<S>) {
  if (state.kind !== 'lift' && state.kind !== 'aim' && state.kind !== 'save') return null
  return { id: state.id, turns: state.turns, at: state.kind === 'save' ? state.at : null }
}
