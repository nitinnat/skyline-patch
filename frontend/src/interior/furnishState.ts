import { nextTurn } from '../farm/turns'
import type { Spot } from './furniture'

// What the page is doing with the furniture inside: nothing, arranging (with a piece picked to move, turn or put
// away), or placing one piece, `aim` while a spot is picked and `save` while it saves. A move started while arranging
// goes back to arranging once it is done.
export type Furnish =
  | { kind: 'idle' }
  | { kind: 'arranging'; picked: number | null }
  | { kind: 'aim'; id: number; turns: number; back: boolean }
  | { kind: 'save'; id: number; turns: number; at: Spot; back: boolean }

export type FurnishEvent =
  | { type: 'start'; id: number; turns: number }
  | { type: 'arrange' }
  | { type: 'done' }
  | { type: 'pick'; id: number | null }
  | { type: 'turn' }
  | { type: 'save'; at: Spot }
  | { type: 'refused' }
  | { type: 'placed' }
  | { type: 'cancel' }

export const IDLE: Furnish = { kind: 'idle' }

const after = (back: boolean): Furnish => (back ? { kind: 'arranging', picked: null } : IDLE)

export function furnishStep(state: Furnish, event: FurnishEvent): Furnish {
  switch (event.type) {
    case 'start':
      return { kind: 'aim', id: event.id, turns: event.turns, back: state.kind === 'arranging' }
    case 'arrange':
      return state.kind === 'idle' ? { kind: 'arranging', picked: null } : state
    case 'done':
      return state.kind === 'arranging' ? IDLE : state
    case 'pick':
      return state.kind === 'arranging' ? { kind: 'arranging', picked: event.id } : state
    case 'turn':
      return state.kind === 'aim' ? { ...state, turns: nextTurn(state.turns) } : state
    case 'save':
      return state.kind === 'aim' ? { ...state, kind: 'save', at: event.at } : state
    case 'refused':
      return state.kind === 'save' ? { kind: 'aim', id: state.id, turns: state.turns, back: state.back } : state
    case 'placed':
      return state.kind === 'save' ? after(state.back) : state
    case 'cancel':
      return state.kind === 'aim' ? after(state.back) : state
  }
}
