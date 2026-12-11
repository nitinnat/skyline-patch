import type { Point } from './grid'
import { nextTurn } from './turns'

// Placing and arranging pieces, the same outdoors (decorations on tiles) and indoors (furniture on floor and wall
// spots). `lift` while a just-bought piece rises off the shop; `aim` while its preview stands at `at`, which `fits` or
// not, until a tap or a drag on it moves it (`none` once the scene has said there is nowhere it could go); `save` while
// Place saves that spot. A move started while arranging comes back to arranging.
export type Placement<S> =
  | { kind: 'idle' }
  | { kind: 'arranging'; picked: number | null }
  | { kind: 'lift'; id: number; turns: number }
  | { kind: 'aim'; id: number; turns: number; at: S | null; fits: boolean; none: boolean; back: boolean }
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
      if (event.lift) return state.kind === 'idle' ? { kind: 'lift', id, turns } : state
      const back = state.kind === 'arranging' || (state.kind === 'aim' && state.back)
      return { kind: 'aim', id, turns, at: null, fits: false, none: false, back }
    }
    case 'lifted':
      return state.kind === 'lift'
        ? { kind: 'aim', id: state.id, turns: state.turns, at: null, fits: false, none: false, back: false }
        : state
    case 'aim':
      return state.kind === 'aim' ? { ...state, at: event.at, fits: event.at !== null && event.fits, none: event.at === null } : state
    case 'turn':
      return state.kind === 'aim' ? { ...state, turns: nextTurn(state.turns) } : state
    case 'place':
      return state.kind === 'aim' && state.at !== null && state.fits
        ? { kind: 'save', id: state.id, turns: state.turns, at: state.at, back: state.back }
        : state
    case 'refused':
      return state.kind === 'save' ? { ...state, kind: 'aim', fits: true, none: false } : state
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

// The gardener hides the floor he stands on and the tiles just behind him and to either side, seen from the camera
// that looks north over his shoulder.
const hidden = (tile: Point, hero: Point) => Math.abs(tile.x - hero.x) <= 1 && tile.y <= hero.y && tile.y >= hero.y - 2

// Where a new or stored piece's preview first stands: of the free spots, the nearest to the middle of the view (`to`)
// that the gardener does not hide, or any free spot if he hides them all.
export function startSpot<S>(free: S[], tilesOf: (spot: S) => Point[], to: { x: number; y: number }, hero: Point) {
  const clear = free.filter((spot) => !tilesOf(spot).some((tile) => hidden(tile, hero)))
  const away = (spot: S) => {
    const tiles = tilesOf(spot)
    const x = tiles.reduce((sum, tile) => sum + tile.x + 0.5, 0) / tiles.length
    const y = tiles.reduce((sum, tile) => sum + tile.y + 0.5, 0) / tiles.length
    return Math.hypot(x - to.x, y - to.y)
  }
  return (clear.length ? clear : free).reduce<S | null>((best, spot) => (best !== null && away(best) <= away(spot) ? best : spot), null)
}
