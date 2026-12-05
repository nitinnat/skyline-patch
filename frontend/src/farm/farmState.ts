import type { Interaction, Owned } from './grid'

// What the farm page is doing (playing, arranging or placing a decoration) and the one panel or sheet it shows.
// Arranging clears the panel and any placement by construction; the desktop Today panel is separate and persistent.
export type Mode = { kind: 'play' } | { kind: 'edit' } | { kind: 'place'; chosen: Owned }

export type Overlay =
  | { kind: 'none' }
  | { kind: 'today' }
  | { kind: 'pot'; id: number }
  | { kind: 'weather' }
  | { kind: 'level' }
  | { kind: 'shop'; focus?: string[] }
  | { kind: 'shed' }
  | { kind: 'location' }

export interface FarmState {
  mode: Mode
  overlay: Overlay
}

export type FarmAction =
  | { type: 'open'; overlay: Exclude<Overlay, { kind: 'none' }> }
  | { type: 'close'; kind: Overlay['kind'] }
  | { type: 'interact'; interaction: Interaction | null }
  | { type: 'edit' }
  | { type: 'play' }
  | { type: 'place'; chosen: Owned }
  | { type: 'placed'; chosen: Owned }

const NONE: Overlay = { kind: 'none' }
const PLAY: Mode = { kind: 'play' }

export const startState = (editing: boolean): FarmState => ({ mode: editing ? { kind: 'edit' } : PLAY, overlay: NONE })

export function farmReducer(state: FarmState, action: FarmAction): FarmState {
  const { mode, overlay } = state
  switch (action.type) {
    case 'open':
      if (mode.kind === 'edit' && action.overlay.kind !== 'weather' && action.overlay.kind !== 'level') return state
      return { mode: action.overlay.kind === 'shop' && mode.kind === 'place' ? PLAY : mode, overlay: action.overlay }
    case 'close':
      return overlay.kind === action.kind ? { mode, overlay: NONE } : state
    case 'interact': {
      const next = action.interaction
      if (mode.kind === 'edit') return state
      if (next?.kind === 'plant') return { mode, overlay: { kind: 'pot', id: next.potId } }
      if (next) return { mode, overlay: { kind: next.kind } }
      return overlay.kind === 'shop' || overlay.kind === 'shed' ? { mode, overlay: NONE } : state
    }
    case 'edit':
      return { mode: { kind: 'edit' }, overlay: NONE }
    case 'play':
      return { mode: PLAY, overlay: mode.kind === 'edit' ? NONE : overlay }
    case 'place':
      return { mode: { kind: 'place', chosen: action.chosen }, overlay }
    case 'placed':
      return mode.kind === 'place' && mode.chosen === action.chosen ? { mode: PLAY, overlay } : state
  }
}
