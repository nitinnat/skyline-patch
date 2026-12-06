import type { AlbumTab } from './Album'
import type { Interaction, Owned, Point } from './grid'
import { nextTurn } from './turns'

// A placement: `lift` while a just-bought item rises off the closing shop, `aim` while the owner picks a spot and
// turns it, and `save` while the chosen spot is saved.
export type Placement = { chosen: Owned; turns: number } & ({ step: 'lift' | 'aim' } | { step: 'save'; at: Point })

// What the farm page is doing (playing, arranging or placing a decoration) and the one panel or sheet it shows.
// Arranging clears the panel and any placement by construction; the desktop Today panel is separate and persistent.
export type Mode = { kind: 'play' } | { kind: 'edit' } | ({ kind: 'place' } & Placement)

export type Overlay =
  | { kind: 'none' }
  | { kind: 'today' }
  | { kind: 'pot'; id: number }
  | { kind: 'weather' }
  | { kind: 'album'; tab: AlbumTab }
  | { kind: 'shop'; focus?: string[]; tab?: 'home' | 'cottage' }
  | { kind: 'shed' }
  | { kind: 'land'; key: string }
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
  | { type: 'bought'; chosen: Owned }
  | { type: 'place'; chosen: Owned }
  | { type: 'turn' }
  | { type: 'save'; at: Point }
  | { type: 'refused' }
  | { type: 'placed'; chosen: Owned }
  | { type: 'cancel'; chosen: Owned }

const NONE: Overlay = { kind: 'none' }
const PLAY: Mode = { kind: 'play' }

export const startState = (editing: boolean): FarmState => ({ mode: editing ? { kind: 'edit' } : PLAY, overlay: NONE })

export function farmReducer(state: FarmState, action: FarmAction): FarmState {
  const { mode, overlay } = state
  switch (action.type) {
    case 'open':
      if (mode.kind === 'edit' && !['weather', 'album'].includes(action.overlay.kind)) return state
      return { mode: action.overlay.kind === 'shop' && mode.kind === 'place' ? PLAY : mode, overlay: action.overlay }
    case 'close':
      if (mode.kind === 'place' && mode.step === 'lift' && action.kind === 'shop' && overlay.kind === 'shop')
        return { mode: { ...mode, step: 'aim' }, overlay: NONE }
      return overlay.kind === action.kind ? { mode, overlay: NONE } : state
    case 'interact': {
      const next = action.interaction
      if (mode.kind === 'edit' || (mode.kind === 'place' && mode.step === 'lift')) return state
      if (next?.kind === 'plant') return { mode, overlay: { kind: 'pot', id: next.potId } }
      if (next?.kind === 'home') return { mode, overlay: { kind: 'shop', tab: 'home' } }
      if (next) return { mode, overlay: next }
      return ['shop', 'shed', 'land'].includes(overlay.kind) ? { mode, overlay: NONE } : state
    }
    case 'edit':
      return { mode: { kind: 'edit' }, overlay: NONE }
    case 'play':
      return { mode: PLAY, overlay: mode.kind === 'edit' ? NONE : overlay }
    case 'bought':
      return mode.kind === 'play' && overlay.kind === 'shop'
        ? { mode: { kind: 'place', chosen: action.chosen, turns: action.chosen.decoration.turns, step: 'lift' }, overlay }
        : state
    case 'place':
      return { mode: { kind: 'place', chosen: action.chosen, turns: action.chosen.decoration.turns, step: 'aim' }, overlay }
    case 'turn':
      return mode.kind === 'place' && mode.step === 'aim'
        ? { mode: { ...mode, turns: nextTurn(mode.turns) }, overlay }
        : state
    case 'save':
      return mode.kind === 'place' && mode.step === 'aim'
        ? { mode: { kind: 'place', chosen: mode.chosen, turns: mode.turns, step: 'save', at: action.at }, overlay }
        : state
    case 'refused':
      return mode.kind === 'place' && mode.step === 'save'
        ? { mode: { kind: 'place', chosen: mode.chosen, turns: mode.turns, step: 'aim' }, overlay }
        : state
    case 'placed':
      return mode.kind === 'place' && mode.step === 'save' && mode.chosen === action.chosen ? { mode: PLAY, overlay } : state
    case 'cancel':
      return mode.kind === 'place' && mode.step === 'aim' && mode.chosen === action.chosen ? { mode: PLAY, overlay } : state
  }
}
