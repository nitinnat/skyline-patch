import type { AlbumTab } from './Album'
import type { Interaction, Owned, Point } from './grid'
import { IDLE, type Placement, placementStep, type PlacementEvent } from './placement'

// What the farm page is doing (playing, arranging or placing a decoration) and the one panel or sheet it shows.
// Arranging clears the panel and any placement by construction; the desktop Today panel is separate and persistent.
export type Mode = Placement<Point>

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
  | { kind: 'greenhouse'; tray?: number }
  | { kind: 'larder' }
  | { kind: 'press' }
  | { kind: 'seedTin' }
  | { kind: 'sketchbook' }
  | { kind: 'hive' }
  | { kind: 'henhouse' }
  | { kind: 'wood' }
  | { kind: 'mothSheet' }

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
  | PlacementEvent<Point>

const NONE: Overlay = { kind: 'none' }
const ARRANGING: Mode = { kind: 'arranging', picked: null }

export const startState = (editing: boolean): FarmState => ({ mode: editing ? ARRANGING : IDLE, overlay: NONE })

export function farmReducer(state: FarmState, action: FarmAction): FarmState {
  const { mode, overlay } = state
  switch (action.type) {
    case 'open':
      if (mode.kind === 'arranging' && !['weather', 'album'].includes(action.overlay.kind)) return state
      return { mode: action.overlay.kind === 'shop' ? IDLE : mode, overlay: action.overlay }
    case 'close':
      if (mode.kind === 'lift' && action.kind === 'shop' && overlay.kind === 'shop')
        return { mode: placementStep(mode, { type: 'lifted' }), overlay: NONE }
      return overlay.kind === action.kind ? { mode, overlay: NONE } : state
    case 'interact': {
      const next = action.interaction
      if (mode.kind === 'arranging' || mode.kind === 'lift' || next?.kind === 'bench') return state
      if (next?.kind === 'plant') return { mode, overlay: { kind: 'pot', id: next.potId } }
      if (next?.kind === 'home') return { mode, overlay: { kind: 'shop', tab: 'home' } }
      if (next?.kind === 'almanac') return { mode, overlay: { kind: 'album', tab: 'almanac' } }
      if (next) return { mode, overlay: next }
      return ['shop', 'shed', 'land', 'greenhouse', 'larder', 'seedTin', 'sketchbook', 'press'].includes(overlay.kind)
        ? { mode, overlay: NONE }
        : state
    }
    case 'edit':
      return { mode: ARRANGING, overlay: NONE }
    case 'play':
      return { mode: IDLE, overlay: mode.kind === 'arranging' ? NONE : overlay }
    case 'bought': {
      const { id, turns } = action.chosen.decoration
      return mode.kind === 'idle' && overlay.kind === 'shop' ? { mode: { kind: 'lift', id, turns }, overlay } : state
    }
    default: {
      const next = placementStep(mode, action)
      return next === mode ? state : { mode: next, overlay }
    }
  }
}
